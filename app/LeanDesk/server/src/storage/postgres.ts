import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Pool, type PoolClient } from 'pg'
import { worksheet } from '@leandesk/shared'
import { app } from '../paths'
import { sha } from '../digest'
import { problem } from '../problem'
import type { WorksheetStore } from './store'

export type Database = { host: string; port: number; password: string }

export function connectDatabase({ host, port, password }: Database) {
  if (
    !/^[0-9a-f]{64}$/.test(password) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error('Check the LeanDesk database credentials and port.')
  const pool = new Pool({
    host,
    port,
    password,
    user: 'leandesk_app',
    database: 'leandesk',
    max: 4,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 15000,
    statement_timeout: 4500,
    lock_timeout: 3000,
    options: '-c search_path=leandesk',
  })
  pool.on('error', () =>
    console.warn('PostgreSQL disconnected. The next request will reconnect.'),
  )
  return pool
}

const migrations = ['001_playground.sql']
async function initialize(client: PoolClient) {
  // Serialize competing first launches. Never seed a second document on reopen.
  await client.query('SELECT pg_advisory_xact_lock(173108, 7)')
  await client.query(`CREATE TABLE IF NOT EXISTS leandesk.schema_version (
    version integer PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`)
  const { rows } = await client.query<{ version: number; checksum: string }>(
    'SELECT version,checksum FROM leandesk.schema_version ORDER BY version',
  )
  if (rows.length > migrations.length)
    throw Error('Unsupported LeanDesk database version.')
  for (const [index, name] of migrations.entries()) {
    const sql = readFileSync(
      join(app, 'server', 'migrations', name),
      'utf8',
    ).replace(/\r\n/g, '\n')
    const hash = sha(sql)
    if (rows[index]) {
      if (rows[index].version !== index + 1 || rows[index].checksum !== hash)
        throw Error(
          'Unrecognized LeanDesk database version or migration checksum.',
        )
      continue
    }
    await client.query(sql)
    await client.query(
      'INSERT INTO leandesk.schema_version(version,checksum) VALUES($1,$2)',
      [index + 1, hash],
    )
  }
  const active = await client.query<{ id: string; workspace: string }>(`
    SELECT d.id, d.workspace_id AS workspace FROM playground_state s
    JOIN documents d ON s.active_document_id=d.id AND d.workspace_id=s.workspace_id
    JOIN workspaces w ON w.id=s.workspace_id WHERE w.kind='playground'`)
  if (active.rows.length !== 1)
    throw Error('No unique active worksheet. Check the LeanDesk database.')
  return active.rows[0]
}

export async function openPostgres(pool: Pool): Promise<WorksheetStore> {
  const client = await pool.connect()
  let broken = false
  const disconnected = () => {
    broken = true
  }
  client.on('error', disconnected)
  let active
  try {
    await client.query('BEGIN')
    active = await initialize(client)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(disconnected)
    throw error
  } finally {
    client.off('error', disconnected)
    client.release(broken)
  }

  const { id, workspace } = active
  const lost = () =>
    problem(409, 'The active worksheet changed. Reload the Playground.')
  const unavailable = () =>
    problem(
      503,
      'PostgreSQL unavailable. Check Docker and the database service.',
    )
  const matches = `d.id=$1 AND d.workspace_id=$2 AND EXISTS (
    SELECT 1 FROM playground_state s WHERE s.workspace_id=d.workspace_id AND s.active_document_id=d.id
  )`
  async function load() {
    const result = await pool
      .query<{
        source: string
        revision: string
      }>('SELECT source, revision::text FROM documents d WHERE ' + matches, [id, workspace])
      .catch(() => {
        throw unavailable()
      })
    const row = result.rows[0]
    if (!row) throw lost()
    return { text: worksheet.parse(row.source), digest: row.revision }
  }
  return {
    id: 'pg.' + workspace + '.' + id,
    storage: 'postgres',
    async digest() {
      const result = await pool
        .query<{
          revision: string
        }>('SELECT revision::text FROM documents d WHERE ' + matches, [id, workspace])
        .catch(() => {
          throw unavailable()
        })
      if (!result.rows[0]) throw lost()
      return result.rows[0].revision
    },
    load,
    async save(base, text) {
      if (!/^(0|[1-9]\d{0,18})$/.test(base))
        throw problem(400, 'Invalid document revision.')
      if (!worksheet.safeParse(text).success)
        throw problem(400, 'Invalid Lean source.')
      // Both writes share one statement and commit together. A pending browser
      // retry may already have committed exactly one revision ahead of its base.
      const result = await pool
        .query<{ revision: string }>(
          `
        WITH changed AS (
          UPDATE documents d SET source=$3, revision=revision+1, updated_at=clock_timestamp()
          WHERE ${matches} AND d.revision::text=$4 AND source IS DISTINCT FROM $3
          RETURNING id, revision
        )
        UPDATE playground_worksheets t SET ever_edited=true FROM changed c
          WHERE t.document_id=c.id RETURNING c.revision::text`,
          [id, workspace, text, base],
        )
        .catch(() => {
          throw unavailable()
        })
      if (result.rows[0]) return result.rows[0].revision
      const current = await load()
      if (
        current.text === text &&
        (current.digest === base ||
          current.digest === String(BigInt(base) + 1n))
      )
        return current.digest
      throw problem(409, 'Another client saved a different worksheet revision.')
    },
    // Managed history lives in the browser tab.
    history: () => [],
    revision() {
      throw problem(404, 'Open History in the current browser tab.')
    },
  }
}

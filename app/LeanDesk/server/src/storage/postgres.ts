import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Pool, type PoolClient } from 'pg'
import { expirePriorLease, playground } from './playground'
import { backups } from './backups'
import { release } from './archive'
import { app } from '../paths'
import { sha } from '../digest'
import { problem } from '../problem'
import type { WorksheetStore } from './store'

export type Database = {
  host: string
  port: number
  password: string
  backupRoot?: string
}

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

const migrations = ['001_playground.sql', '002_writer.sql']
async function initialize(client: PoolClient, root: string) {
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
  // Verify all already-applied checksums before opening an older schema.
  let protectedUpgrade = false
  async function protectUpgrade() {
    const {
      rows: [state],
    } = await client.query(
      'SELECT workspace_id FROM playground_state FOR UPDATE',
    )
    if (!state) throw Error('Missing Playground during upgrade.')
    await backups(root, state.workspace_id).protect(client, 'before-upgrade')
    protectedUpgrade = true
  }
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
    if (rows.length && !protectedUpgrade) await protectUpgrade()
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
  const {
    rows: [previous],
  } = await client.query(
    "SELECT settings FROM preferences WHERE category='release'",
  )
  if (previous?.settings.version !== release) {
    if (rows.length && !protectedUpgrade) await protectUpgrade()
    await client.query(
      "INSERT INTO preferences(category,settings) VALUES('release',$1) ON CONFLICT(category) DO UPDATE SET settings=excluded.settings,version=preferences.version+1",
      [{ version: release }],
    )
  }
  return active.rows[0]
}

export async function openPostgres(
  pool: Pool,
  root: string,
): Promise<WorksheetStore> {
  const client = await pool.connect()
  let broken = false
  const disconnected = () => {
    broken = true
  }
  client.on('error', disconnected)
  let active
  try {
    await client.query('BEGIN')
    active = await initialize(client, root)
    await expirePriorLease(client, active.workspace)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(disconnected)
    throw error
  } finally {
    client.off('error', disconnected)
    client.release(broken)
  }

  const desk = playground(
    pool,
    active.workspace,
    backups(root, active.workspace),
  )
  return {
    id: 'pg.' + active.workspace,
    storage: 'postgres',
    playground: desk,
    load: desk.load,
    digest: desk.digest,
    async save() {
      throw problem(409, 'A worksheet and editing lease are required.')
    },
    history: () => [],
    revision() {
      throw problem(404, 'Open History in the current browser tab.')
    },
  }
}

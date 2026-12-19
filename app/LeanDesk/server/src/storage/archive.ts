import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import {
  defaults,
  settingsSchema,
  maxLimit,
  title,
  worksheet,
} from '@leandesk/shared'
import { version } from '../../package.json'
import { sha } from '../digest'
import { problem } from '../problem'
import { readSettings, writeSettings } from './preferences'
import { pack, unpack } from './zip'

export const release = version
const instant = z.iso.datetime({ precision: 3 })
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const entry = z.strictObject({
  id: z.uuid().lowercase(),
  title,
  position: z.int().min(0).max(2147483647),
  pinned: z.boolean(),
  suspended: z.boolean(),
  edited: z.boolean(),
  created: instant,
  updated: instant,
  closed: instant.nullable(),
  expires: instant.nullable(),
  file: z.string(),
  sha256: digest,
})
const manifest = z.strictObject({
  format: z.literal('LeanDesk Playground'),
  version: z.literal(1),
  release: z
    .string()
    .regex(/^\d+\.\d+\.\d+[.\w-]*$/)
    .max(64),
  workspace: z.uuid().lowercase(),
  created: instant,
  active: z.uuid().lowercase(),
  worksheets: z.array(entry).min(1).max(4096),
})
const settings = z.strictObject({
  application: settingsSchema,
  limit: z.int().min(0).max(maxLimit),
})
const pathFor = (index: number) =>
  'worksheets/' + String(index + 1).padStart(4, '0') + '.lean'
const json = (value: unknown) =>
  Buffer.from(JSON.stringify(value, null, 2) + '\n')
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const invalid = () =>
  problem(
    400,
    'Invalid or incompatible LeanDesk archive. Check the file, format and checksums.',
  )

// Caller holds the Playground state lock for all reads and writes.
export async function capture(db: PoolClient, workspace: string) {
  const {
    rows: [state],
  } = await db.query(
    `
 SELECT active_document_id AS active,
   (SELECT settings FROM preferences WHERE category='checking') AS checking,
   (SELECT count(*) FROM documents WHERE workspace_id=$1) AS count,
   (SELECT sum(octet_length(source)) FROM documents WHERE workspace_id=$1) AS bytes
 FROM playground_state WHERE workspace_id=$1`,
    [workspace],
  )
  if (
    !state ||
    Number(state.count) > 4096 ||
    Number(state.bytes) > 32 * 1024 * 1024
  )
    throw problem(
      413,
      'Playground exceeds the archive limit of 4,096 worksheets or 32 MiB.',
    )
  const { rows } = await db.query(
    `
 SELECT d.id,d.title,d.source,d.created_at AS created,d.updated_at AS updated,
 t.position,t.pinned,t.ever_edited AS edited,t.checking_suspended AS suspended,
 t.closed_at AS closed,t.expires_at AS expires
 FROM documents d JOIN playground_worksheets t ON d.id=t.document_id
 WHERE d.workspace_id=$1 ORDER BY t.closed_at DESC NULLS FIRST,t.position,d.id`,
    [workspace],
  )
  if (rows.length !== Number(state.count))
    throw problem(409, 'Incomplete worksheet metadata.')
  const files = new Map<string, Buffer>()
  const worksheets = rows.map(({ source, ...row }, i) => {
    const file = pathFor(i)
    files.set(file, Buffer.from(source))
    return { ...row, file, sha256: sha(source) }
  })
  const options = {
    application: (await readSettings(db)).value,
    limit: state.checking?.limit ?? 0,
  }
  const contents = {
    format: 'LeanDesk Playground',
    version: 1,
    workspace,
    active: state.active,
    worksheets,
  }
  const hash = sha(JSON.stringify({ contents, options }))
  return {
    hash,
    storage: options.application.storage,
    pristine:
      rows.length === 1 &&
      !rows[0].edited &&
      !rows[0].pinned &&
      !rows[0].suspended &&
      rows[0].title === 'Worksheet 1' &&
      !rows[0].source &&
      !options.limit &&
      JSON.stringify(options.application) === JSON.stringify(defaults),
    build() {
      files.set('settings.json', json(options))
      files.set(
        'manifest.json',
        json({ ...contents, release, created: new Date().toISOString() }),
      )
      files.set(
        'checksums.json',
        json({
          manifest: sha(files.get('manifest.json')!),
          settings: sha(files.get('settings.json')!),
        }),
      )
      let bytes
      try {
        bytes = pack(files)
      } catch {
        throw problem(413, 'Archive exceeds the 32 MiB expanded limit.')
      }
      inspect(bytes)
      return bytes
    },
  }
}

export function inspect(bytes: Buffer, now = Date.now()) {
  try {
    const files = unpack(bytes)
    const read = (path: string) => JSON.parse(utf8.decode(files.get(path)!))
    const hashes = z
      .strictObject({ manifest: digest, settings: digest })
      .parse(read('checksums.json'))
    if (
      hashes.manifest !== sha(files.get('manifest.json')!) ||
      hashes.settings !== sha(files.get('settings.json')!)
    )
      throw invalid()
    const meta = manifest.parse(read('manifest.json'))
    const options = settings.parse(read('settings.json'))
    if (files.size !== meta.worksheets.length + 3) throw invalid()
    let open = 0,
      expired = 0
    const seen = new Set<string>()
    const rows = meta.worksheets.map((row, i) => {
      const { file, id, closed, expires } = row
      if (
        seen.has(id) ||
        file !== pathFor(i) ||
        sha(files.get(file)!) !== row.sha256
      )
        throw invalid()
      seen.add(id)
      if (closed === null) {
        if (expires !== null || row.position !== open++ || row.position !== i)
          throw invalid()
      } else {
        if (!expires || !row.edited || row.pinned || id === meta.active)
          throw invalid()
        const duration = Date.parse(expires) - Date.parse(closed)
        if (!(duration > 0 && duration <= 90 * 86400000)) throw invalid()
        if (Date.parse(expires) <= now) expired++
      }
      return { ...row, source: worksheet.parse(utf8.decode(files.get(file)!)) }
    })
    if (!seen.has(meta.active) || !open) throw invalid()
    const summary = {
      release: meta.release,
      created: meta.created,
      open,
      expired,
      trash: rows.length - open - expired,
      fingerprint: sha(bytes),
    }
    return { rows, options, summary, active: meta.active }
  } catch {
    throw invalid()
  }
}

export async function replace(
  db: PoolClient,
  workspace: string,
  archive: ReturnType<typeof inspect>,
) {
  const {
    rows: [{ next }],
  } = await db.query(
    'SELECT max(revision)+1 AS next FROM documents WHERE workspace_id=$1',
    [workspace],
  )
  await db.query('DELETE FROM documents WHERE workspace_id=$1', [workspace])
  // The deferred foreign key verifies the active selection at commit.
  const rows = archive.rows.filter(
    (r) => !r.expires || Date.parse(r.expires) > Date.now(),
  )
  for (let i = 0; i < rows.length; i += 100) {
    await db.query(
      `
   WITH src AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS r(
     id uuid,title text,source text,created timestamptz,updated timestamptz,
     "position" integer,pinned boolean,edited boolean,suspended boolean,closed timestamptz,expires timestamptz)),
   inserted AS (INSERT INTO documents(id,workspace_id,title,source,created_at,updated_at,revision)
     SELECT id,$1,title,source,created,updated,$3 FROM src RETURNING id)
   INSERT INTO playground_worksheets(document_id,workspace_id,position,pinned,ever_edited,checking_suspended,closed_at,expires_at)
   SELECT id,$1,position,pinned,edited,suspended,closed,expires FROM src JOIN inserted USING(id)`,
      [workspace, JSON.stringify(rows.slice(i, i + 100)), next],
    )
  }
  const { version } = await readSettings(db)
  await writeSettings(db, { version, value: archive.options.application })
  await db.query(
    `INSERT INTO preferences(category,settings) VALUES ('checking',$1),('history',$2)
   ON CONFLICT(category) DO UPDATE SET settings=excluded.settings,version=preferences.version+1`,
    [{ limit: archive.options.limit }, { key: randomUUID() }],
  )
  await db.query(
    `UPDATE playground_state SET active_document_id=$2,revision=revision+1,
 generation=generation+1,writer=NULL,lease_until=NULL WHERE workspace_id=$1`,
    [workspace, archive.active],
  )
}

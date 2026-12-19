import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../paths'
import { problem } from '../problem'
import { connectDatabase, openPostgres, type Database } from './postgres'
import type { WorksheetStore } from './store'

export function settings(): Database {
  if (process.env.LEANDESK_CONTAINER === '1')
    return {
      host: 'db',
      backupRoot: '/backups',
      port: 5432,
      password: readFileSync('/run/desk-key/password', 'utf8').trim(),
    }
  const password = process.env.LEANDESK_DB_PASSWORD ?? ''
  delete process.env.LEANDESK_DB_PASSWORD
  return {
    host: '127.0.0.1',
    backupRoot:
      process.env.LEANDESK_BACKUP_ROOT ||
      join(app, '..', 'LeanDesk-data', 'backups'),
    port: Number(process.env.LEANDESK_DB_PORT || 55432),
    password,
  }
}

const temporary: WorksheetStore = {
  id: 'temporary.alpha2',
  storage: 'temporary',
  load: () => ({ text: '', digest: 'temporary' }),
  async save() {
    throw problem(503, 'Temporary worksheet. Download a copy.')
  },
  history: () => [],
  revision() {
    throw problem(404, 'No temporary history.')
  },
}

export async function openManaged(config: Database | null) {
  const pool = config ? connectDatabase(config) : null
  let dir: string | undefined
  async function close() {
    await pool?.end()
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  }
  try {
    if (pool && !config?.backupRoot) throw Error('Missing backup directory.')
    const store = pool
      ? await openPostgres(pool, config!.backupRoot!)
      : temporary
    // Core requires a working directory and URI. Only the Lean buffer has text.
    dir = mkdtempSync(join(tmpdir(), 'leandesk-'))
    mkdirSync(join(dir, 'Practice'))
    for (const name of ['lean-toolchain', 'lakefile.toml'])
      copyFileSync(join(app, name), join(dir, name))
    return { store, dir, file: join(dir, 'Practice', 'Workspace.lean'), close }
  } catch (e) {
    await close()
    throw e
  }
}

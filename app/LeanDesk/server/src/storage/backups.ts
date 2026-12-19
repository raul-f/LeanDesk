import { randomUUID } from 'node:crypto'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import type { PoolClient } from 'pg'
import { readSettings } from './preferences'
import { capture } from './archive'
import { problem } from '../problem'

type Snapshot = Awaited<ReturnType<typeof capture>>
const daily = /^daily-(\d{4}-\d\d-\d\d)-([0-9a-f]{64})\.zip$/
const date = (time: Date) => time.toISOString().slice(0, 10)
const warning =
  'Local backup failed. Check the backup folder, space and permissions. Editing can continue.'

// The weekly tier keeps the newest day in each earlier UTC week. A single
// physical ZIP serves either tier. Never rotate manual or safety snapshots.
export function prune(names: string[], keep: Snapshot['storage']) {
  const weeks = new Set<number>()
  const days = names
    .filter((n) => daily.test(n))
    .sort()
    .reverse()
  return days.filter((name, i) => {
    const week = Math.floor((Date.parse(name.slice(6, 16)) / 86400000 + 3) / 7)
    if (i < keep.daily) return false
    if (weeks.size < keep.weekly && !weeks.has(week)) {
      weeks.add(week)
      return false
    }
    return true
  })
}

export function backups(root: string, workspace: string) {
  const folder = join(root, workspace)
  const info: { folder: string; latest?: string; warning: string } = {
    folder:
      process.env.LEANDESK_CONTAINER === '1'
        ? 'app/LeanDesk-data/backups/' + workspace
        : folder,
    warning: '',
  }
  let completed = '',
    checked = '',
    retry = 0
  function write(name: string, snapshot: Snapshot) {
    const data = snapshot.build()
    mkdirSync(folder, { recursive: true })
    const temp = join(folder, randomUUID() + '.tmp')
    try {
      writeFileSync(temp, data, { flag: 'wx', mode: 0o600, flush: true })
      if (!readFileSync(temp).equals(data)) throw Error('Incomplete backup')
      renameSync(temp, join(folder, name))
    } finally {
      rmSync(temp, { force: true })
    }
    if (daily.test(name)) info.latest = name.slice(6, 16)
    info.warning = ''
    return name
  }
  async function protect(
    db: PoolClient,
    reason: 'before-upgrade' | 'before-restore' | 'manual',
  ) {
    try {
      const snapshot = await capture(db, workspace)
      return write(
        reason + '-' + date(new Date()) + '-' + randomUUID() + '.zip',
        snapshot,
      )
    } catch {
      info.warning = warning
      throw problem(
        503,
        'Verified recovery copy failed. Check the backup folder, available space and archive limits. No replacement or upgrade was made.',
      )
    }
  }
  async function automatic(db: PoolClient, now = new Date(), review = false) {
    const today = date(now)
    if (!review && (completed === today || retry > now.getTime())) return
    // Contain database errors as well as filesystem errors. A failed routine
    // backup must not poison the caller's transaction.
    await db.query('SAVEPOINT daily_backup')
    try {
      mkdirSync(folder, { recursive: true })
      const names = readdirSync(folder)
        .filter((n) => daily.test(n))
        .sort()
        .reverse()
      const last = names[0]
      info.latest = last?.slice(6, 16)
      if (!last?.startsWith('daily-' + today + '-')) {
        const snapshot = await capture(db, workspace)
        if (
          (last || !snapshot.pristine) &&
          !last?.endsWith('-' + snapshot.hash + '.zip')
        ) {
          const name = 'daily-' + today + '-' + snapshot.hash + '.zip'
          write(name, snapshot)
          names.unshift(name)
        }
      }
      const { value } = await readSettings(db)
      for (const name of prune(names, value.storage)) rmSync(join(folder, name))
      if (names[0]?.startsWith('daily-' + today + '-')) completed = today
      checked = today
      info.warning = ''
    } catch {
      await db.query('ROLLBACK TO SAVEPOINT daily_backup')
      info.warning = warning
      retry = now.getTime() + 60000
    }
    await db.query('RELEASE SAVEPOINT daily_backup')
  }
  function due(review: boolean) {
    return review || (completed !== date(new Date()) && retry <= Date.now())
  }
  return {
    info,
    protect,
    automatic,
    due,
    checkDate: () => checked !== date(new Date()),
  }
}

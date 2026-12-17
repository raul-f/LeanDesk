import { randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

function processScope() {
  const machine = hostname()
  if (!machine) return null
  const scope = [
    process.platform,
    machine,
    process.env.LEANDESK_CONTAINER === '1',
  ]
  if (process.platform === 'linux') {
    try {
      scope.push(
        readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(),
        readlinkSync('/proc/self/ns/pid'),
      )
    } catch {
      return null
    }
  }
  return JSON.stringify(scope)
}
const scope = processScope()

function abandoned(marker: string) {
  if (!scope || !lstatSync(marker).isFile()) return false
  const owner = JSON.parse(readFileSync(marker, 'utf8'))
  if (
    owner?.scope !== scope ||
    !Number.isSafeInteger(owner.pid) ||
    owner.pid < 1 ||
    owner.pid > 0x7fffffff
  )
    return false
  try {
    process.kill(owner.pid, 0)
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
  return false
}

// A late cleanup can only remove its own uniquely named marker.
function release(lock: string, name: string) {
  unlinkSync(join(lock, name))
  try {
    rmdirSync(lock)
  } catch (e) {
    // Another writer may have filled or removed the empty directory.
    if (
      !['ENOENT', 'EEXIST', 'ENOTEMPTY'].includes(
        (e as NodeJS.ErrnoException).code ?? '',
      )
    )
      throw e
  }
}

function reclaim(lock: string) {
  try {
    if (!lstatSync(lock).isDirectory()) return false // Legacy PID or unknown file.
    const names = readdirSync(lock)
    if (!names.length) rmdirSync(lock)
    else {
      const name = names[0]
      if (
        names.length !== 1 ||
        !/^owner-[0-9a-f-]{36}\.json$/.test(name) ||
        !abandoned(join(lock, name))
      )
        return false
      release(lock, name)
    }
    return true
  } catch {
    // Incomplete metadata, ambiguous ownership or a concurrent recovery.
    return false
  }
}

function busy() {
  return Object.assign(Error('Workspace busy'), { code: 'EEXIST' })
}

export function acquireSaveLock(
  dir: string,
  writeOwner = writeFileSync,
): () => void {
  const lock = join(dir, '.saving')
  const name = 'owner-' + randomUUID() + '.json'
  // Never rename over .saving. Even an old PID-only file must block a save.
  for (let attempt = 0; ; attempt++) {
    try {
      mkdirSync(lock)
      break
    } catch (error) {
      if (attempt === 0 && reclaim(lock)) continue
      if (lstatSync(lock, { throwIfNoEntry: false })) throw busy()
      throw error
    }
  }

  let published = false
  try {
    writeOwner(join(lock, name), JSON.stringify({ pid: process.pid, scope }), {
      flag: 'wx',
    })
    published = true
    // Another writer may have reclaimed the empty directory between mkdir
    // and writeOwner. Enter only if our marker is the sole entry. It stays
    // present throughout the save, so a late contender must back out.
    const names = readdirSync(lock)
    if (names.length !== 1 || names[0] !== name) throw busy()
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (!published && code === 'EEXIST') throw error
    if (code === 'ENOENT' || code === 'ENOTDIR') throw busy()
    try {
      release(lock, name)
    } catch {}
    throw error
  }
  return () => release(lock, name)
}

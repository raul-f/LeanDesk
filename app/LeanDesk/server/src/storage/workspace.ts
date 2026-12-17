import { createHash, randomUUID } from 'node:crypto'
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  statSync,
  realpathSync,
} from 'node:fs'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { app } from '../paths'
import { worksheet } from '@leandesk/shared'

export { app }
export const sha = (text: string | Buffer) =>
  createHash('sha256').update(text).digest('hex')
export const problem = (status: number, message: string) =>
  Object.assign(new Error(message), { status })
export function validate(text: unknown) {
  const parsed = worksheet.safeParse(text)
  if (!parsed.success)
    throw problem(
      400,
      'Use UTF-8 Lean source up to one million characters with LF line endings.',
    )
  return parsed.data
}
function read(path: string) {
  const bytes = readFileSync(path)
  return validate(
    new TextDecoder('utf-8', { fatal: true })
      .decode(bytes)
      .replace(/\r\n?/g, '\n'),
  )
}
const pattern = /^\d{13}-[0-9a-f-]{36}\.lean$/
export function openWorkspace(
  dir: string,
  source?: string,
  replace = renameSync,
) {
  dir = resolve(dir)
  const rel = relative(app, dir)
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))
    throw Error('Choose a data directory outside the application.')
  const practice = join(dir, 'Practice'),
    file = join(practice, 'Workspace.lean')
  const history = join(dir, '.history'),
    marker = join(dir, '.leandesk-id')
  if (source && existsSync(file))
    throw Error(
      'Import cancelled. Your existing worksheet is safe at ' +
        file +
        '. Start without --import, or choose another --data directory.',
    )
  const seed = source ? read(source) : undefined
  mkdirSync(practice, { recursive: true })
  mkdirSync(history, { recursive: true })
  const list = () =>
    readdirSync(history)
      .filter((n) => pattern.test(n))
      .sort()
      .reverse()
  if (!existsSync(file)) {
    if (!source && (existsSync(marker) || list().length))
      throw Error(
        'Worksheet missing. Restore a .lean copy from ' +
          history +
          ' with --import.',
      )
    writeFileSync(file, seed ?? read(join(app, 'tests', 'Example.lean')), {
      flag: 'wx',
      flush: true,
    })
  }
  for (const name of ['lean-toolchain', 'lakefile.toml']) {
    if (!existsSync(join(dir, name)))
      copyFileSync(join(app, name), join(dir, name), constants.COPYFILE_EXCL)
  }
  if (!existsSync(marker)) writeFileSync(marker, randomUUID(), { flag: 'wx' })
  const id = sha(realpathSync(dir) + '\n' + readFileSync(marker, 'utf8'))
  const load = () => {
    try {
      const text = read(file)
      return { text, digest: sha(text) }
    } catch {
      throw problem(
        409,
        'Cannot read Workspace.lean. Check the file before reloading.',
      )
    }
  }
  load()
  function revision(name: string) {
    if (
      typeof name !== 'string' ||
      !pattern.test(name) ||
      !existsSync(join(history, name))
    )
      throw problem(404, 'Revision unavailable. Reopen History.')
    return read(join(history, name))
  }
  function prune() {
    // Keep the last 30 saves and up to 30 older half-hour checkpoints.
    const seen = new Set()
    for (const name of list().slice(30)) {
      const bucket = Math.floor(Number(name.slice(0, 13)) / 1800000)
      if (seen.size >= 30 || seen.has(bucket)) unlinkSync(join(history, name))
      else seen.add(bucket)
    }
  }
  async function save(base: string, text: string) {
    validate(text)
    const temp = file + '.' + randomUUID() + '.tmp'
    const lock = join(dir, '.saving')
    let locked = false,
      revisionMade = false
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          if (!locked) {
            writeFileSync(lock, String(process.pid), { flag: 'wx' })
            locked = true
          }
          const current = load()
          if (current.text === text) return current.digest
          if (current.digest !== base)
            throw problem(409, 'The worksheet changed on disk.')
          if (!revisionMade) {
            const stamp = Math.max(
              Date.now(),
              Number(list()[0]?.slice(0, 13) || 0) + 1,
            )
            writeFileSync(
              join(history, stamp + '-' + randomUUID() + '.lean'),
              current.text,
              { flag: 'wx', flush: true },
            )
            revisionMade = true
          }
          writeFileSync(temp, text, { flush: true })
          if (load().digest !== base)
            throw problem(409, 'The worksheet changed during save.')
          replace(temp, file)
          try {
            prune()
          } catch (e) {
            console.warn('Could not prune history:', String(e))
          }
          return sha(text)
        } catch (e) {
          if (
            !(e instanceof Error) ||
            !('code' in e) ||
            typeof e.code !== 'string'
          )
            throw e
          if (
            attempt >= 5 ||
            !['EPERM', 'EACCES', 'EBUSY', 'EEXIST'].includes(e.code)
          ) {
            if (!locked && e.code === 'EEXIST')
              throw problem(
                423,
                'Workspace busy. Check .saving in the data folder. See README.',
              )
            throw e
          }
          await sleep(40 * 2 ** attempt)
        }
      }
    } finally {
      try {
        unlinkSync(temp)
      } catch {}
      if (locked) unlinkSync(lock)
    }
  }
  return {
    dir,
    file,
    id,
    load,
    save,
    revision,
    history: () =>
      list().map((name) => ({
        name,
        time: Number(name.slice(0, 13)),
        bytes: statSync(join(history, name)).size,
      })),
  }
}

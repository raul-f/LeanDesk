import { getEventListeners } from 'node:events'
import { execFileSync } from 'node:child_process'
import { acquireSaveLock } from '../server/src/storage/saveLock.ts'
import { Parser, Trace } from '../server/src/lean/trace.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  renameSync,
  unlinkSync,
  readdirSync,
  mkdirSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openWorkspace, app } from '../server/src/storage/workspace.ts'
import { Lean } from '../server/src/lean/lean.ts'
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'Learning Lean α '))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 4 }))
  return dir
}
test('imports a Windows worksheet once and never overwrites a working copy', async (t) => {
  const dir = temp(t),
    file = join(dir, 'old.lean')
  writeFileSync(file, '-- α\r\n')
  const w = openWorkspace(dir, file)
  const { text, digest } = w.load()
  assert.equal(text, '-- α\n')
  await w.save(digest, '-- new')
  assert.throws(() => openWorkspace(dir, file), /Import cancelled/)
  assert.equal(openWorkspace(dir).id, w.id)
  assert.equal(w.load().text, '-- new')
  assert.equal(readFileSync(file, 'utf8'), '-- α\r\n')
  assert.equal(w.revision(w.history()[0].name), text)
  unlinkSync(w.file)
  assert.throws(() => openWorkspace(dir), /missing/)
  assert.throws(() => openWorkspace(app), /outside/)
})
test('simulated Windows rename lock retries successfully', async (t) => {
  let count = 0
  const w = openWorkspace(temp(t), undefined, (a, b) => {
    if (!count++) throw Object.assign(Error('locked'), { code: 'EPERM' })
    renameSync(a, b)
  })
  await w.save(w.load().digest, '-- saved')
  assert.equal(count, 2)
  assert.equal(w.history().length, 1)
})
test('a competing edit during retry survives', async (t) => {
  const w = openWorkspace(temp(t), undefined, (a, b) => {
    writeFileSync(b, '-- external')
    throw Object.assign(Error('locked'), { code: 'EBUSY' })
  })
  await assert.rejects(w.save(w.load().digest, '-- new'), { status: 409 })
  assert.equal(w.load().text, '-- external')
})
test('automatic history samples ten-second intervals across restarts while explicit saves preserve every replacement', async (t) => {
  const root = temp(t)
  let now = 1700000000000
  const open = () => openWorkspace(root, undefined, undefined, () => now)
  let w = open()
  const original = w.load().text
  const history = () => w.history().map((r) => w.revision(r.name))
  async function write(text, kind) {
    await w.save(w.load().digest, text, kind)
    assert.equal(w.load().text, text)
  }
  await write('one')
  now += 9999
  w = open()
  await write('two', 'auto')
  assert.deepEqual(history(), [original])
  now++
  await write('three')
  assert.deepEqual(history(), ['two', original])
  await write('four', 'manual')
  await write('five', 'restore')
  await write('five', 'manual')
  assert.deepEqual(history(), ['four', 'three', 'two', original])
})

test('history is bounded and duplicate saves are idempotent', async (t) => {
  const w = openWorkspace(temp(t))
  let digest = w.load().digest
  for (let i = 0; i < 66; i++)
    digest = await w.save(digest, '-- ' + i, 'manual')
  const rows = w.history()
  assert.ok(rows.length >= 30 && rows.length <= 60)
  await w.save('previous', '-- 65')
  assert.equal(w.history().length, rows.length)
  assert.equal(w.revision(rows[0].name), '-- 64')
  await assert.rejects(w.save(digest, 'x'.repeat(1000001)), { status: 400 })
})
test('a slow or aborted request cancels only its own LSP id', async (t) => {
  const dir = temp(t),
    lean = new Lean(dir, join(dir, 'Workspace.lean'))
  const sent = []
  lean.send = (m) => sent.push(m)
  lean.stop = () => assert.fail('must not stop the process')
  const live = lean.request('independent', {})
  await assert.rejects(lean.request('slow', {}, null, 20), { status: 504 })
  assert.deepEqual(sent.at(-1), {
    method: '$/cancelRequest',
    params: { id: 2 },
  })
  const controller = new AbortController()
  const other = lean.request('obsolete', {}, controller.signal)
  controller.abort()
  await assert.rejects(other, /Superseded/)
  assert.equal(sent.at(-1).params.id, 3)
  lean.receive({ id: 2, result: 'late' })
  lean.receive({ id: 1, result: 'ok' })
  assert.equal(await live, 'ok')
  assert.equal(lean.pending.size, 0)
})

test('one shared startup probe, then a separate parse deadline for the latest text', async (t) => {
  const parser = new Parser(temp(t))
  let ready,
    launches = 0
  parser.launch = () => {
    launches++
  }
  const sent = []
  parser.send = (s, ms) => {
    sent.push([s, ms])
    return s === ''
      ? new Promise((resolve) => {
          ready = resolve
        })
      : Promise.resolve([])
  }
  const startup = parser.warm()
  const old = parser.parse('old', () => false)
  const current = parser.parse('current', () => true)
  assert.equal(launches, 1)
  assert.deepEqual(sent, [['', 90000]])
  ready([])
  await startup
  await assert.rejects(old, /Superseded/)
  assert.deepEqual(await current, [])
  assert.deepEqual(sent, [
    ['', 90000],
    ['current', 20000],
  ])
})
test('cached syntax survives restart, proof states are fresh, edits and damaged caches miss', async (t) => {
  const root = temp(t)
  writeFileSync(join(root, 'lean-toolchain'), 'test')
  const text = 'example : True := by trivial'
  let queries = 0,
    parses = 0
  const point = { line: 0, character: 18 }
  const lean = {
    root,
    version: 1,
    synced: text,
    child: {},
    request: async () => ({ goals: ['state ' + ++queries] }),
  }
  function session() {
    const tr = new Trace(lean)
    tr.parser.parse = async () => {
      parses++
      const range = { start: point, end: { line: 0, character: 20 } }
      return [{ command: range, steps: [range] }]
    }
    return tr
  }
  const first = await session().at(text, point)
  const next = await session().at(text, point)
  assert.equal(parses, 1)
  assert.notDeepEqual(first.steps[0].goals, next.steps[0].goals)
  const file = join(root, '.trace-index.json')
  assert.doesNotMatch(readFileSync(file, 'utf8'), /example|state [12]/)
  writeFileSync(file, 'broken')
  await session().at(text, point)
  assert.equal(parses, 2)
  lean.synced = text + ' '
  await session().at(lean.synced, point)
  assert.equal(parses, 3)
})

test('missing, invalid UTF-8 and invalid worksheet contents give distinct conflicts', async (t) => {
  const w = openWorkspace(temp(t))
  const { digest } = w.load()
  for (const [bytes, pattern] of [
    [Buffer.from([255]), /UTF-8/],
    ['bad\0data', /invalid characters/],
  ]) {
    writeFileSync(w.file, bytes)
    assert.throws(w.load, { status: 409, message: pattern })
    await assert.rejects(w.save(digest, '-- replace'), {
      status: 409,
      message: pattern,
    })
    assert.deepEqual(readFileSync(w.file), Buffer.from(bytes))
  }
  unlinkSync(w.file)
  assert.throws(w.load, { status: 409, message: /missing/ })
})

test('after process exit only one writer can reclaim a lock and the digest still applies', async (t) => {
  const dir = temp(t)
  const w = openWorkspace(dir)
  const old = w.load().digest
  const lock = join(dir, '.saving')
  // A child exits without calling its unlock function.
  execFileSync(process.execPath, [
    '--import',
    'tsx',
    '--input-type=module',
    '-e',
    "import {acquireSaveLock} from './server/src/storage/saveLock.ts'; acquireSaveLock(process.argv[1])",
    dir,
  ])
  assert.ok(existsSync(lock))
  writeFileSync(w.file, '-- external')
  await assert.rejects(w.save(old, '-- replace'), { status: 409 })
  assert.equal(w.load().text, '-- external')
  assert.ok(!existsSync(lock))
  const release = acquireSaveLock(dir)
  assert.throws(() => acquireSaveLock(dir), { code: 'EEXIST' })
  const saving = w.save(w.load().digest, '-- next')
  release()
  await saving
  assert.equal(w.load().text, '-- next')
  assert.equal(
    readdirSync(dir).filter((n) => n.startsWith('.saving')).length,
    0,
  )
})

test('never reclaim live, foreign, corrupt or legacy owners from the PID alone', async (t) => {
  const dir = temp(t),
    lock = join(dir, '.saving')
  const release = acquireSaveLock(dir)
  const marker = join(lock, readdirSync(lock)[0])
  const active = readFileSync(marker, 'utf8')
  for (const owner of [
    active,
    JSON.stringify({ pid: 2147483647, scope: 'other container' }),
    'broken',
  ]) {
    writeFileSync(marker, owner)
    assert.throws(() => acquireSaveLock(dir), { code: 'EEXIST' })
    assert.equal(readFileSync(marker, 'utf8'), owner)
  }
  writeFileSync(marker, active)
  release()
  mkdirSync(lock)
  acquireSaveLock(dir)()
  const w = openWorkspace(dir)
  const before = w.load()
  writeFileSync(lock, '123')
  await assert.rejects(w.save(before.digest, '-- blocked'), { status: 423 })
  assert.equal(readFileSync(lock, 'utf8'), '123')
  assert.deepEqual(w.load(), before)
  assert.deepEqual(w.history(), [])
  unlinkSync(lock)
  await w.save(before.digest, '-- unlocked')
  assert.equal(w.load().text, '-- unlocked')
})

test('a delayed writer cannot enter a lock claimed during empty-directory recovery', (t) => {
  const dir = temp(t)
  const lock = join(dir, '.saving')
  let unlock, owner
  const delayedWrite = (...args) => {
    // Pause the first writer just after mkdir. A second writer sees an
    // empty directory, recovers it and enters its critical section.
    unlock = acquireSaveLock(dir)
    owner = readdirSync(lock)
    writeFileSync(...args)
  }
  assert.throws(() => acquireSaveLock(dir, delayedWrite), { code: 'EEXIST' })
  assert.deepEqual(readdirSync(lock), owner)
  assert.throws(() => acquireSaveLock(dir), { code: 'EEXIST' })
  unlock()
  assert.ok(!existsSync(lock))
})

test('a failed send or cancellation leaves no pending request or abort handler', async (t) => {
  const dir = temp(t),
    lean = new Lean(dir, join(dir, 'Workspace.lean'))
  const fail = () => {
    throw Error('broken pipe')
  }
  const signal = new AbortController()
  lean.send = fail
  await assert.rejects(
    lean.request('write', {}, signal.signal, 10),
    /broken pipe/,
  )
  assert.equal(lean.pending.size, 0)
  assert.equal(getEventListeners(signal.signal, 'abort').length, 0)
  lean.send = () => {}
  const pending = lean.request('query', {}, signal.signal)
  lean.send = fail
  signal.abort()
  await assert.rejects(pending, /Superseded/)
  assert.equal(lean.pending.size, 0)
  lean.send = () => {}
  const deadline = lean.request('query', {}, undefined, 15)
  lean.send = fail
  await assert.rejects(deadline, { status: 504 })
  assert.equal(lean.pending.size, 0)
})

test('a synchronous Trace write error clears all timers on the failed stream', async (t) => {
  const parser = new Parser(temp(t), { stop: () => {} })
  parser.proc = { stdin: { write: () => {} } }
  const first = parser.send('one', 1000, 'expired')
  parser.proc.stdin.write = () => {
    throw Error('broken pipe')
  }
  const second = parser.send('two', 1000, 'expired')
  await Promise.all(
    [first, second].map((p) => assert.rejects(p, /broken pipe/)),
  )
  assert.equal(parser.queue.length, 0)
  assert.equal(parser.proc, null)
})

test('a missing or damaged Mathlib install never silently checks a Mathlib buffer in Core', async (t) => {
  const original = process.env.LEANDESK_ENV_DIR
  const env = temp(t)
  process.env.LEANDESK_ENV_DIR = env
  t.after(() => {
    if (original === undefined) delete process.env.LEANDESK_ENV_DIR
    else process.env.LEANDESK_ENV_DIR = original
  })
  const { pointer } = await import('../scripts/environment.mjs')
  const { withDesk } = await import('./examples/harness.mjs')
  await withDesk(async (post) => {
    const before = await post('load')
    assert.equal(before.mathlib, 'missing')
    await post('sync', { text: before.text, environment: 'mathlib' }, 422)
    writeFileSync(pointer(), '../wrong')
    assert.equal((await post('load')).mathlib, 'damaged')
    await post('sync', { text: before.text, environment: 'mathlib' }, 422)
    const { token } = await post('sync', {
      text: before.text,
      environment: 'core',
    })
    assert.deepEqual((await post('diagnostics', { token })).messages, [])
    assert.equal((await post('load')).digest, before.digest)
  })
})

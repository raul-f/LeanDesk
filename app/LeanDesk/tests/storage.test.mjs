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
test('history is bounded and duplicate saves are idempotent', async (t) => {
  const w = openWorkspace(temp(t))
  let digest = w.load().digest
  for (let i = 0; i < 66; i++) digest = await w.save(digest, '-- ' + i)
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

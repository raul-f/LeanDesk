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
import { openWorkspace, app } from '../workspace.mjs'
import { Lean } from '../lean.mjs'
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

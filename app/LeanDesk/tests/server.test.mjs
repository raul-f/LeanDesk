import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  copyFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeDesk } from '../server.mjs'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
const original = readFileSync('tests/Example.lean', 'utf8').replace(/\r/g, '')
test('live worksheet', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'Learning Lean α '))
  mkdirSync(join(dir, 'Practice'))
  const f = join(dir, 'Practice', 'Workspace.lean')
  for (const name of ['lean-toolchain', 'lakefile.toml'])
    copyFileSync(name, join(dir, name))
  writeFileSync(f, original)
  const { server, lean } = makeDesk(dir)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    lean.stop()
    server.close()
    rmSync(dir, { force: true, recursive: true, maxRetries: 4 })
  })
  const url = 'http://127.0.0.1:' + server.address().port
  async function post(action, body = {}, expect = 200, headers = {}) {
    const r = await fetch(url + '/api/' + action, {
      method: 'POST',
      headers: {
        'X-Lean-Desk': '1',
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    })
    const v = await r.json()
    assert.equal(r.status, expect, JSON.stringify(v))
    return v
  }
  let { digest: base } = await post('load')
  const state = (line, character) => post('goal', { base, line, character })
  async function save(text) {
    base = (await post('save', { base, text })).digest
  }
  await t.test(
    'reject foreign origin, form post and non-public files',
    async () => {
      await post('load', {}, 403, { Origin: 'https://example.org' })
      await post('save', { base, text: 'bad' }, 403, { 'X-Lean-Desk': '0' })
      assert.equal((await fetch(url + '/server.mjs')).status, 404)
    },
  )
  await t.test('direct CLI and actual intermediate goals', async () => {
    execFileSync('lean', [f], { cwd: dir })
    assert.match(
      (await state(5, original.split('\n')[5].length)).goals[0],
      /⊢ g \(f a\) = g \(f c\)/,
    )
    assert.match((await state(6, 9)).goals[0], /⊢ g \(f b\) = g \(f c\)/)
    const end = await state(7, 9)
    assert.deepEqual(end.goals, [])
    assert.deepEqual(end.messages, [])
  })
  await t.test('real diagnostics change, including placeholders', async () => {
    await save(original.replace('rw [h₂]', 'oops'))
    assert.ok((await state(6, 9)).messages.some((d) => d.severity === 1))
    await save(original.replace('rw [h₂]', 'sorry'))
    assert.ok(
      (await state(6, 9)).messages.some(
        (d) => d.severity === 2 && /sorry/.test(d.message),
      ),
    )
    await save(original)
    assert.deepEqual((await state(7, 9)).messages, [])
  })
  await t.test('multiple goals, Unicode and no tactic context', async () => {
    await save(
      'example (P Q : Prop) (h : P) (k : Q) : P ∧ Q := by\n  constructor\n  · exact h\n  · exact k\n',
    )
    const split = await state(1, 13)
    assert.equal(split.goals.length, 2)
    assert.deepEqual(split.messages, [])
    assert.equal((await state(0, 0)).goals, null)
    await save(original)
    assert.deepEqual((await state(7, 9)).goals, [])
  })
  await t.test(
    'server termination, saving while offline, automatic and manual restart',
    async () => {
      const before = lean.generation,
        proc = lean.child
      const done = once(proc, 'exit')
      proc.kill('SIGKILL')
      await done
      assert.equal((await post('status')).online, false)
      await save(original + '\n#check Nat\n')
      assert.equal(readFileSync(f, 'utf8'), original + '\n#check Nat\n')
      assert.ok(
        (await state(7, 9)).messages.some((d) => d.message.includes('Nat')),
      )
      assert.ok(lean.generation > before)
      await post('restart')
      assert.deepEqual((await state(7, 9)).goals, [])
    },
  )
  await t.test('stale revisions never overwrite a changed file', async () => {
    writeFileSync(f, '-- external')
    await post('save', { base, text: original }, 409)
    await post('goal', { base, line: 0, character: 0 }, 409)
    assert.equal(readFileSync(f, 'utf8'), '-- external')
  })
})

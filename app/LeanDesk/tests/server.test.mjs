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
  const timeline = (line, character) => post('trace', { base, line, character })
  await t.test(
    'Trace indexes an entire proof from one cursor position, in source order',
    async () => {
      await state(6, 9)
      const t = await timeline(6, 9)
      assert.equal(t.active, 1)
      assert.deepEqual(
        t.steps.map((s) => s.source),
        ['by', 'rw [h₁]', 'rw [h₂]'],
      )
      assert.match(t.steps[0].goals[0], /⊢ g \(f a\) = g \(f c\)/)
      assert.match(t.steps[1].goals[0], /⊢ g \(f b\) = g \(f c\)/)
      assert.deepEqual(t.steps[2].goals, [])
      assert.equal((await timeline(7, 9)).active, 2)
      assert.equal((await timeline(5, 27)).active, 0)
      assert.deepEqual((await timeline(0, 1)).steps, [])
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
  await t.test(
    'Trace keeps branches, comments and adjacent theorems distinct',
    async () => {
      const src =
        'example (P Q : Prop) (h : P) (k : Q) : P ∧ Q := by\n  constructor -- by pretend\n  · exact h\n  · exact k\n\nexample : True := by trivial\n'
      await save(src)
      const r = await state(1, 13)
      assert.deepEqual(r.messages, [])
      const t = await timeline(1, 13)
      assert.deepEqual(
        t.steps.map((s) => s.source),
        ['by', 'constructor', '· exact h', '· exact k'],
      )
      assert.deepEqual(
        t.steps.map((s) => s.goals?.length),
        [1, 2, 1, 0],
      )
      assert.match(t.steps[2].goals[0], /⊢ Q/)
      assert.equal(
        (await timeline(t.steps[2].line, t.steps[2].character)).active,
        2,
      )
      assert.deepEqual(
        (await timeline(5, 10)).steps.map((s) => s.source),
        ['by', 'trivial'],
      )
      assert.deepEqual((await timeline(4, 0)).steps, [])
    },
  )
  await t.test(
    'Trace respects embedded proofs, same-line tactics and UTF-16 columns',
    async () => {
      const src =
        'example (P : Prop) (h : P) : P := by\n  have x : P := by exact h\n  exact x\nexample /- 𝔸 -/ : True ∧ True := by constructor; trivial; trivial\n'
      await save(src)
      assert.deepEqual((await state(2, 9)).messages, [])
      assert.deepEqual(
        (await timeline(1, 24)).steps.map((s) => s.source),
        ['by', 'exact h'],
      )
      assert.deepEqual(
        (await timeline(2, 9)).steps.map((s) => s.source),
        ['by', 'have x : P := by exact h', 'exact x'],
      )
      const have = (await timeline(2, 9)).steps[1]
      assert.match(have.goals[0], /x : P/)
      assert.equal((await timeline(have.line, have.character)).active, 1)
      const t = await timeline(3, 0)
      assert.deepEqual(
        t.steps.map((s) => s.source),
        ['by', 'constructor', 'trivial', 'trivial'],
      )
      assert.deepEqual(
        t.steps.map((s) => s.goals.length),
        [1, 2, 1, 0],
      )
    },
  )
  await t.test(
    'Trace changes when a tactic is replaced, with no reused stale state',
    async () => {
      await save(original.replace('rw [h₁]', 'rw [← h₂]'))
      await state(6, 11)
      const r = await timeline(6, 11)
      assert.equal(r.steps[1].source, 'rw [← h₂]')
      assert.match(r.steps[1].goals[0], /⊢ g \(f a\) = g \(f b\)/)
      await save(original)
      await state(6, 9)
    },
  )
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
    await post('trace', { base, line: 0, character: 0 }, 409)
    assert.equal(readFileSync(f, 'utf8'), '-- external')
  })
})

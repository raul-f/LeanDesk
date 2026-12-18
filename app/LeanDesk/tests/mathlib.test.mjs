// Optional, offline integration suite for the production bundle. Never use
// the user's worksheet or accept an external URL, even inside Compose.
import { test } from 'node:test'
import { once } from 'node:events'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { makeDesk } from '../server/dist/index.mjs'
import { connect, point } from './examples/harness.mjs'

const image = `module
import Mathlib.Data.Set.Image
#check Set.image_univ
example (f : Nat → Nat) : f '' Set.univ = Set.range f := by
  exact Set.image_univ
`
const tactic = `module
import Mathlib.Tactic.SimpRw
example (n m : Nat) (h : n = m) : (fun _ : Nat => n) = (fun _ => m) := by
  simp_rw [h]
`
const core = 'example (n : Nat) : n = n := by\n  rfl\n'
const full = image.replace('Mathlib.Data.Set.Image', 'Mathlib')

test('Mathlib production workspace', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'LeanDesk math α '))
  const servers = []
  t.after(async () => {
    for (const desk of servers) await desk.shutdown()
    await rm(dir, { recursive: true, force: true, maxRetries: 10 })
  })
  async function open() {
    const desk = makeDesk(dir)
    servers.push(desk)
    desk.server.listen(0, '127.0.0.1')
    await once(desk.server, 'listening')
    const api = await connect(desk.server.address().port, { close: true })
    assert.equal(api.opening.mathlib, 'ready', 'Run Mathlib setup first')
    return { ...desk, ...api }
  }
  const { post, opening, lean, trace, file, shutdown } = await open()
  async function verify(text, environment = 'mathlib', expectError = false) {
    const { token } = await post('sync', { text, environment })
    const { messages } = await post('diagnostics', { token })
    const errors = messages.filter((m) => m.severity <= 2)
    if (expectError) {
      assert.ok(errors.some((m) => m.severity === 1))
      return token
    }
    assert.deepEqual(errors, [])
    const p = { token, ...point(text, ' := by') }
    assert.equal((await post('goal', p)).goals?.length, 1)
    const result = await post('trace', p)
    assert.deepEqual(
      result.steps.map((s) => s.source),
      ['by', text.trimEnd().split('\n').at(-1).trim()],
    )
    assert.deepEqual(result.steps[1].goals, [])
    if (text.includes('#check')) {
      const hover = await post('hover', { token, line: 2, character: 14 })
      assert.match(hover.contents.value, /image_univ/)
    }
    return token
  }
  let old
  await t.test('Core, targeted import, hover and stale tokens', async () => {
    old = await verify(core, 'core')
    await verify(image)
    await post('diagnostics', { token: old }, 412)
    assert.equal(await readFile(file, 'utf8'), opening.text)
  })
  await t.test(
    'unchanged imports keep the parser, changed syntax replaces it',
    async () => {
      const parser = trace.parser.proc
      await verify(image.replace('  exact', '   exact'))
      assert.equal(trace.parser.proc, parser)
      await verify(tactic)
      assert.notEqual(trace.parser.proc, parser)
    },
  )
  await t.test(
    'unknown module reports an error and recovery needs no file edit on disk',
    async () => {
      await verify(
        'module\nimport Mathlib.NoSuchLeanDeskModule\n',
        'mathlib',
        true,
      )
      await verify(image)
      assert.deepEqual(await post('history'), [])
    },
  )
  await t.test('full library and restart back in Core', async () => {
    old = await verify(full)
    await post('restart')
    await verify(core, 'core')
    assert.equal(lean.project, null)
    await post('diagnostics', { token: old }, 412)
  })
  await t.test(
    'reopen a saved worksheet with its original history',
    async () => {
      await post('save', { text: image, base: opening.digest, kind: 'manual' })
      const history = await post('history')
      assert.equal(history.length, 1)
      await shutdown()
      const next = await open()
      assert.equal(next.opening.text, image)
      assert.deepEqual(await next.post('history'), history)
      const { token } = await next.post('sync', {
        text: image,
        environment: 'mathlib',
      })
      const r = await next.post('diagnostics', { token })
      assert.deepEqual(
        r.messages.filter((m) => m.severity <= 2),
        [],
      )
      assert.equal(
        (await next.post('trace', { token, ...point(image, ' := by') })).total,
        2,
      )
    },
  )
})

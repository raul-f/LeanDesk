import { request } from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeDesk } from '../server/src/index.ts'
import { once } from 'node:events'
import { execFile, execFileSync } from 'node:child_process'
const original = readFileSync('tests/Example.lean', 'utf8').replace(/\r/g, '')
test('live worksheet', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'Learning Lean α '))
  mkdirSync(join(dir, 'Practice'))
  const f = join(dir, 'Practice', 'Workspace.lean')
  for (const name of ['lean-toolchain', 'lakefile.toml'])
    copyFileSync(name, join(dir, name))
  writeFileSync(f, original)
  const { server, lean, shutdown } = makeDesk(dir)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await shutdown()
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    })
  })
  const url = 'http://127.0.0.1:' + server.address().port
  let workspace,
    token,
    buffer = original
  async function post(action, body = {}, expect = 200, headers = {}) {
    const r = await fetch(url + '/api/' + action, {
      method: 'POST',
      headers: {
        'X-Lean-Desk': '1',
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ workspace, ...body }),
    })
    const v = await r.json()
    assert.equal(r.status, expect, JSON.stringify(v))
    return v
  }
  await t.test(
    'rejects a foreign Host even without an Origin header',
    async () => {
      // Set Host directly. A browser or fetch can replace it with the URL host.
      const status = await new Promise((resolve, reject) => {
        request(
          url + '/',
          { headers: { Host: 'example.org:' + server.address().port } },
          (res) => {
            res.resume()
            resolve(res.statusCode)
          },
        )
          .on('error', reject)
          .end()
      })
      assert.equal(status, 403)
    },
  )
  const opened = await post('load')
  workspace = opened.workspace
  let base = opened.digest
  const state = async (line, character) => {
    token = (await post('sync', { text: buffer })).token
    const [goal, diag] = await Promise.all([
      post('goal', { token, line, character }),
      post('diagnostics', { token }),
    ])
    return { ...goal, ...diag }
  }
  async function save(text) {
    base = (await post('save', { base, text })).digest
    buffer = text
  }
  await t.test(
    'reject foreign origin, form post and non-public files',
    async () => {
      await post('load', {}, 403, { Origin: 'https://example.org' })
      await post('save', { base, text: 'bad' }, 403, { 'X-Lean-Desk': '0' })
      assert.equal((await fetch(url + '/server.mjs')).status, 404)
    },
  )
  const timeline = (line, character) =>
    post('trace', { token, line, character })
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
  await t.test(
    'a later unknown identifier does not hide a valid trace',
    async () => {
      const src = original + '\nexample (a : Nat) : Nat := missingName a\n'
      const current = await post('sync', { text: src })
      const result = await post('trace', {
        token: current.token,
        line: 6,
        character: 9,
      })
      assert.equal(result.steps.length, 3)
      assert.deepEqual(result.steps[2].goals, [])
      const diag = await post('diagnostics', { token: current.token })
      assert.ok(
        diag.messages.some(
          (d) => d.severity === 1 && d.message.includes('missingName'),
        ),
      )
      assert.equal(readFileSync(f, 'utf8'), original)
    },
  )
  await t.test(
    'Lean supplies local types and documentation for the synchronized document',
    async () => {
      await state(6, 9)
      const pos = { token, line: 6, character: 6 }
      assert.match((await post('hover', pos)).contents.value, /h₁ : a = b/)
      assert.equal(await post('hover', { token, line: 0, character: 2 }), null)
      await post('hover', { ...pos, character: 1000 }, 400)
      const current = await post('sync', { text: '#check List.map' })
      await post('hover', pos, 412)
      const info = await post('hover', {
        token: current.token,
        line: 0,
        character: 13,
      })
      assert.match(info.contents.value, /List\.map/)
      assert.match(info.contents.value, /Applies a function/)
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
      // Terminate the whole Elan tree when simulating a Windows crash.
      if (process.platform === 'win32') lean.processes.stop(proc)
      else proc.kill('SIGKILL')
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
  await t.test(
    'live goals and diagnostics can inspect unsaved changes without writing to disk',
    async () => {
      const before = readFileSync(f, 'utf8')
      const { token } = await post('sync', {
        text: original.replace('rw [h₂]', 'sorry'),
      })
      assert.match(
        (await post('goal', { token, line: 6, character: 9 })).goals[0],
        /g \(f b\)/,
      )
      const result = await post('diagnostics', { token })
      assert.ok(result.messages.some((x) => x.message.includes('sorry')))
      assert.equal(readFileSync(f, 'utf8'), before)
      await post('sync', { text: original })
      await post('diagnostics', { token }, 412)
    },
  )
  await t.test(
    'earlier goal arrives while a later command is still checking',
    async () => {
      const text =
        'import Lean.Elab.Command\n' +
        original +
        '\nrun_cmd do IO.sleep 2500\n#check Nat\n'
      const { token } = await post('sync', { text })
      const generation = lean.generation
      let complete = false
      const pending = post('diagnostics', { token }).then((r) => {
        complete = true
        return r
      })
      const r = await post('goal', { token, line: 7, character: 9 })
      assert.match(r.goals[0], /g \(f b\)/)
      assert.equal(complete, false)
      assert.ok((await pending).messages.some((x) => x.message.includes('Nat')))
      assert.equal(lean.generation, generation)
    },
  )
  await t.test('history is limited to the open workspace', async () => {
    const rows = await post('history')
    assert.ok(rows.length > 0)
    assert.ok(
      (await post('revision', { name: rows.at(-1).name })).text === original,
    )
    await post('revision', { name: '../lean-toolchain' }, 404)
    await post('history', { workspace: 'other' }, 409)
    await post('sync', { text: 12 }, 400)
  })
  await t.test('stale revisions never overwrite a changed file', async () => {
    writeFileSync(f, '-- external')
    await post('save', { base, text: original }, 409)
    await post('save', { workspace: 'other', base, text: 'discard' }, 409)
    await post('goal', { token: 'obsolete', line: 0, character: 0 }, 412)
    await post('trace', { token: 'obsolete', line: 0, character: 0 }, 412)
    assert.equal(readFileSync(f, 'utf8'), '-- external')
  })
})

test('shutdown waits for workspace processes before removing their working directory', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk teardown α '))
  const { server, lean, trace, shutdown } = makeDesk(dir)
  t.after(async () => {
    await shutdown()
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port
  const response = await fetch(root + '/api/load', {
    method: 'POST',
    headers: { 'X-Lean-Desk': '1', 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(response.status, 200)
  const { text } = await response.json()
  await lean.sync(text)
  const seen = new Set()
  // A version probe can still be closing even after the HTTP listener stops.
  const probe = lean.processes.track(
    execFile(process.execPath, ['-e', 'setTimeout(()=>{},150)'], { cwd: dir }),
  )
  probe.once('close', () => seen.add('probe'))
  lean.child.once('close', () => seen.add('lean'))
  trace.parser.proc.once('close', () => seen.add('trace'))
  server.once('close', () => seen.add('http'))
  await Promise.all([shutdown(), shutdown()])
  assert.deepEqual(seen, new Set(['probe', 'lean', 'trace', 'http']))
  assert.equal(server.listening, false)
})

test('project imports work without direct Lean discovery of Lake', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk Lake α '))
  const project = join(dir, 'project')
  const desk = makeDesk(join(dir, 'data'))
  t.after(async () => {
    await desk.shutdown()
    await rm(dir, { recursive: true, force: true, maxRetries: 10 })
  })
  mkdirSync(join(project, 'Practice'), { recursive: true })
  copyFileSync('lean-toolchain', join(project, 'lean-toolchain'))
  writeFileSync(
    join(project, 'lakefile.toml'),
    'name = "Probe"\n[[lean_lib]]\nname = "DeskProbe"\n',
  )
  writeFileSync(join(project, 'DeskProbe.lean'), 'def deskAnswer : Nat := 42\n')
  execFileSync('lake', ['build', 'DeskProbe'], {
    cwd: project,
    windowsHide: true,
  })

  // Simulate Lean looking for a missing extensionless "lake" on Windows.
  // Lake itself is on PATH. The live server must get the project environment.
  const { LAKE, LEAN_PATH } = process.env
  const { lean } = desk
  lean.select(project)
  const signal = AbortSignal.timeout(60000)
  let token
  try {
    process.env.LAKE = join(project, 'bin', 'lake')
    delete process.env.LEAN_PATH
    const text = 'import DeskProbe\nexample : deskAnswer = 42 := by rfl\n'
    token = (await lean.sync(text, signal, crypto.randomUUID())).token
  } finally {
    if (LAKE === undefined) delete process.env.LAKE
    else process.env.LAKE = LAKE
    if (LEAN_PATH === undefined) delete process.env.LEAN_PATH
    else process.env.LEAN_PATH = LEAN_PATH
  }
  const { messages } = await lean.diagnostics(token, signal)
  assert.deepEqual(
    messages.filter((m) => m.severity <= 2),
    [],
  )
})

test('document routes await asynchronous reads without filesystem paths', async (t) => {
  const { routes } = await import('../server/src/api/routes.ts')
  const { WorkspaceProcesses } = await import('../server/src/lean/processes.ts')
  const processes = new WorkspaceProcesses()
  t.after(() => processes.drain())
  const store = {
    id: 'example',
    load: async () => ({ text: 'current', digest: 'rev1' }),
    revision: async (name) => name + ' content',
    history: async () => [{ name: 'old', time: 1, bytes: 11 }],
  }
  const dispatch = routes(
    store,
    { processes, root: process.cwd() },
    { prepare() {} },
  )
  const request = (route, body = {}) =>
    dispatch(
      '/api/' + route,
      { workspace: store.id, ...body },
      new AbortController().signal,
    )
  const opened = await request('load')
  assert.equal(opened.text, 'current')
  assert.equal((await request('status')).digest, 'rev1')
  const [row] = await request('history')
  assert.deepEqual(await request('revision', { name: row.name }), {
    text: 'old content',
  })
})

test('distinct LSP buffers, warm navigation, scoped replies and worker eviction', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk documents '))
  const { lean, shutdown } = makeDesk(dir)
  t.after(async () => {
    await shutdown()
    await rm(dir, { recursive: true, force: true, maxRetries: 10 })
  })
  const [a, b, c, d] = Array.from({ length: 4 }, () => crypto.randomUUID())
  const sent = []
  const send = lean.send.bind(lean)
  lean.send = (packet) => {
    if (packet.method?.startsWith('textDocument/did')) sent.push(packet)
    send(packet)
  }
  const source = 'example (n : Nat) : n = n := by\n  rfl\n#eval 12345'
  const sync = async (id, text = source) =>
    (await lean.sync(text, undefined, id)).token
  const messages = async (token) =>
    (await lean.diagnostics(token)).messages.map((m) => m.message.trim())
  const first = await sync(a),
    uri = lean.uri,
    process = lean.child
  assert.deepEqual(await messages(first), ['12345'])
  const second = await sync(b)
  assert.notEqual(lean.uri, uri)
  assert.notEqual(first, second)
  await assert.rejects(
    lean.goal(first, { line: 0, character: 31 }),
    /Superseded/,
  )
  assert.deepEqual(await messages(second), ['12345'])
  const bad = await sync(c, '#check missingOnC')
  assert.match((await messages(bad)).join(), /missingOnC/)
  const back = await sync(a)
  assert.notEqual(back, first)
  assert.equal(lean.uri, uri)
  assert.deepEqual(await messages(back), ['12345'])
  assert.equal(sent.length, 3)
  await sync(d, '#eval 9')
  assert.deepEqual(lean.loaded, [c, a, d])
  const close = sent.find((x) => x.method === 'textDocument/didClose')
  assert.equal(close.params.textDocument.uri, sent[1].params.textDocument.uri)
  assert.equal(lean.child, process)
  const again = await sync(b, '#eval 21')
  assert.notEqual(lean.uri, close.params.textDocument.uri)
  assert.deepEqual(await messages(again), ['21'])
  const oldVersion = sent.findLast((p) => p.method === 'textDocument/didOpen')
    .params.textDocument.version
  assert.ok(Number.isInteger(oldVersion))
  const changed = await sync(b, '#eval 42')
  assert.deepEqual(await messages(changed), ['42'])
  for (const [target, version] of [
    [lean.uri, undefined],
    [lean.uri, oldVersion],
    [uri, undefined],
    [close.params.textDocument.uri, undefined],
  ]) {
    lean.receive({
      method: 'textDocument/publishDiagnostics',
      params: { uri: target, version, diagnostics: [{ message: 'late' }] },
    })
    assert.equal(lean.messages[0].message.trim(), '42')
  }
  lean.stop()
  assert.deepEqual(lean.loaded, [])
  const fresh = await sync(b, '#eval 44')
  await assert.rejects(lean.diagnostics(changed), /Superseded/)
  assert.deepEqual(await messages(fresh), ['44'])
})

test('repeated exits pause the affected worksheet until manual restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk crash '))
  const { lean, shutdown } = makeDesk(dir)
  t.after(async () => {
    await shutdown()
    await rm(dir, { recursive: true, force: true, maxRetries: 10 })
  })
  const id = crypto.randomUUID()
  for (let i = 0; i < 3; i++) {
    await lean.sync('#eval 1', undefined, id)
    const exited = once(lean.child, 'exit')
    lean.processes.stop(lean.child, true)
    await exited
  }
  await assert.rejects(lean.sync('#eval 1', undefined, id), { status: 422 })
  const other = await lean.sync('#eval 2', undefined, crypto.randomUUID())
  assert.equal(
    (await lean.diagnostics(other.token)).messages[0].message.trim(),
    '2',
  )
  lean.retry()
  await lean.sync('#eval 1', undefined, id)
})

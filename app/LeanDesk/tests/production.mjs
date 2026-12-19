import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { connect } from './examples/harness.mjs'
import { exercise } from './examples/suite.mjs'

const transient = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'UND_ERR_SOCKET',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
])

function transportFailure(error) {
  const code = error.cause?.code ?? error.code
  if (error.name === 'TimeoutError') return error.name
  return transient.has(code) ? code : undefined
}

// One read per expect.poll attempt. A synchronous Compose restart can leave
// an idle HTTP connection unusable. Never claim the browser's editing lease.
// Only actual worksheet text can match the expected string. Returning an
// object lets the existing poll deadline report the last transport error.
export async function savedTextProbe(port) {
  try {
    const { opening } = await connect(port, { close: true, loadTimeout: 2000 })
    return opening.text
  } catch (error) {
    const code = transportFailure(error)
    if (!code) throw error
    return { readError: code, message: error.message }
  }
}

// The in-container health check can pass before the host port is usable.
// Only retry the read-only load, never a save or a persistence assertion.
export async function reconnect(port) {
  const pauses = [100, 200, 400, 800, 1500, 2000]
  for (let attempt = 0; ; attempt++) {
    try {
      return await connect(port, {
        writer: true,
        allowTakeover: false,
        close: true,
        loadTimeout: 2000,
      })
    } catch (error) {
      const code = transportFailure(error)
      if (!code) throw error
      if (attempt === pauses.length) {
        throw new Error(
          'After recreation, POST /api/load on port ' +
            port +
            ' failed after ' +
            (attempt + 1) +
            ' attempts (' +
            code +
            ')',
          { cause: error },
        )
      }
      await delay(pauses[attempt])
    }
  }
}

// Only a new, isolated Compose project is eligible for the write tests.
export async function verifyProduction(t, port, start) {
  await start(false)
  const url = 'http://127.0.0.1:' + port
  // No idle HTTP connections from this run should outlive the first container.
  const response = await fetch(url + '/', { headers: { Connection: 'close' } })
  assert.equal(response.status, 200)
  assert.match(await response.text(), /id="root"/)
  const rejected = await fetch(url + '/', {
    headers: { Origin: 'https://example.org', Connection: 'close' },
  })
  await rejected.text()
  assert.equal(rejected.status, 403)
  const { post, opening, auth } = await connect(port, {
    writer: true,
    close: true,
  })
  assert.equal(opening.storage, 'postgres')
  assert.match(opening.workspace, /^pg[.]/)
  assert.equal(opening.text, '')
  assert.equal(opening.digest, '0')
  const seed = '-- Docker test ' + randomUUID()
  const marker = await post('save', { base: opening.digest, text: seed })
  assert.equal(marker.digest, '1')
  assert.equal((await post('load')).text, seed)
  await exercise(t, (run) => run(post))
  // The examples can run in any order. Persist our own proof and evaluation
  // before recreation, independent of the last example that happened to save.
  const before = await post('load')
  const proof = seed + '\nexample : 6 * 7 = 42 := by rfl\n#eval 6 * 7'
  const checkpoint = await post('save', { base: before.digest, text: proof })
  const saved = await post('load')
  assert.equal(saved.id, opening.id)
  assert.equal(saved.text, proof)
  assert.equal(saved.digest, checkpoint.digest)
  assert.equal(BigInt(saved.digest), BigInt(before.digest) + 1n)
  assert.deepEqual(await post('history'), [])
  const board = await post('access', { mode: 'renew', ...auth })
  const reader = await post('access', { mode: 'open', client: randomUUID() })
  assert.equal(reader.writer, false)
  const value = structuredClone(reader.preferences.value)
  value.appearance.palette = 'Iris'
  value.storage.days = 14
  value.editor.starter = 'Custom'
  value.editor.custom = '-- α · saved template\n'
  const settings = { auth, version: reader.preferences.version, value }
  await post(
    'preferences',
    { ...settings, value: { ...value, storage: { days: 91 } } },
    400,
  )
  const applied = await post('preferences', settings)
  assert.deepEqual(applied.value, value)
  assert.deepEqual(await post('preferences', settings), applied)
  const copy = await post('change', {
    auth,
    revision: board.revision,
    action: { type: 'duplicate', id: opening.id, text: saved.text },
  })
  assert.equal(copy.tabs.length, 2)
  assert.notEqual(copy.active, opening.id)
  const pinned = await post('change', {
    auth,
    revision: copy.revision,
    action: { type: 'pin', id: opening.id, pinned: true },
  })
  const first = await post('sync', { id: opening.id, text: saved.text })
  const second = await post('sync', { id: copy.active, text: saved.text })
  assert.equal(second.generation, first.generation)
  assert.notEqual(first.token, second.token)
  await post(
    'sync',
    { id: opening.id, sequence: first.sequence, text: '-- stale' },
    412,
  )
  assert.equal((await post('status')).token, second.token)
  assert.deepEqual(second.loaded, [opening.id, copy.active])
  await post('diagnostics', { token: first.token }, 412)
  const limited = await post('change', {
    auth,
    revision: pinned.revision,
    action: { type: 'limit', limit: 1 },
  })
  assert.deepEqual((await post('status')).loaded, [copy.active])
  const paused = await post('change', {
    auth,
    revision: limited.revision,
    action: { type: 'suspend', id: copy.active, suspended: true },
  })
  assert.deepEqual((await post('status')).loaded, [])
  await post('sync', { id: copy.active, text: saved.text }, 412)
  await post('change', {
    auth,
    revision: paused.revision,
    action: { type: 'select', id: opening.id },
  })
  const takeover = await post('access', {
    mode: 'take',
    client: randomUUID(),
    generation: auth.generation,
  })
  assert.equal(takeover.writer, true)
  assert.deepEqual(takeover.preferences, applied)
  await post('preferences', { ...settings, version: applied.version }, 409)
  await post('save', { base: saved.digest, text: '-- after takeover' }, 409)
  await post('restart', {}, 409)
  await start(true)
  const {
    post: reopened,
    opening: after,
    auth: current,
  } = await reconnect(port)
  const state = await reopened('access', { mode: 'renew', ...current })
  const observer = await reopened('access', {
    mode: 'open',
    client: randomUUID(),
  })
  assert.equal(observer.writer, false)
  assert.deepEqual(observer.preferences, applied)
  assert.equal(state.active, opening.id)
  assert.equal(state.tabs[0].pinned, true)
  assert.equal(state.tabs[1].id, copy.active)
  assert.equal(state.tabs[1].suspended, true)
  assert.equal(state.limit, 1)
  assert.equal((await reopened('read', { id: copy.active })).text, saved.text)
  assert.equal(after.workspace, opening.workspace)
  assert.equal(after.id, opening.id)
  assert.equal(after.text, saved.text)
  assert.equal(after.digest, saved.digest)
  await reopened('save', { base: '0', text: 'stale' }, 409)
  const { token } = await reopened('sync', { text: after.text })
  const { messages } = await reopened('diagnostics', { token })
  assert.deepEqual(
    messages.map((m) => m.message.trim()),
    ['42'],
  )
  assert.equal((await reopened('status')).engine, 'Lean 4.37.0')
  const fresh = await reopened('change', {
    auth: current,
    revision: state.revision,
    action: { type: 'new' },
  })
  assert.equal(
    (await reopened('read', { id: fresh.active })).text,
    value.editor.custom,
  )
  const closed = await reopened('change', {
    auth: current,
    revision: fresh.revision,
    action: { type: 'close', id: fresh.active, digest: '0' },
  })
  assert.equal(closed.trash.length, 0)
  const { content } = await reopened('archive', {
    mode: 'export',
    auth: current,
  })
  const { summary } = await reopened('archive', {
    mode: 'preview',
    content,
    auth: current,
  })
  assert.equal(summary.open, 2)
  await reopened('save', { base: after.digest, text: '-- after the export' })
  const { filename } = await reopened('archive', {
    mode: 'replace',
    content,
    auth: current,
    revision: closed.revision,
    fingerprint: summary.fingerprint,
  })
  assert.match(filename, /^before-restore-/)
  await reopened(
    'save',
    { base: after.digest, text: '-- stale after recovery' },
    409,
  )
  const restored = await connect(port, {
    writer: true,
    allowTakeover: false,
    close: true,
  })
  assert.equal(restored.opening.text, saved.text)
}

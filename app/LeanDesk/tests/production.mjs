import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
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

// The in-container health check can pass before the host port is usable.
// Only retry the read-only load, never a save or a persistence assertion.
export async function reconnect(port) {
  const pauses = [100, 200, 400, 800, 1500, 2000]
  for (let attempt = 0; ; attempt++) {
    try {
      return await connect(port, { close: true, loadTimeout: 2000 })
    } catch (error) {
      const code = error.cause?.code ?? error.code
      if (!transient.has(code) && error.name !== 'TimeoutError') throw error
      if (attempt === pauses.length) {
        throw new Error(
          'After recreation, POST /api/load on port ' +
            port +
            ' failed after ' +
            (attempt + 1) +
            ' attempts (' +
            (code ?? error.name) +
            ')',
          { cause: error },
        )
      }
      await delay(pauses[attempt])
    }
  }
}

// Require a fresh folder and verify a unique seed through the API before writes.
export async function verifyProduction(t, dir, port, start) {
  const file = join(dir, 'Practice', 'Workspace.lean')
  await mkdir(join(dir, 'Practice'))
  const seed =
    '-- Test only ' + randomUUID() + '\nexample : True := by trivial\n'
  await writeFile(file, seed, { flag: 'wx' })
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
  const { post, opening } = await connect(port, { close: true })
  assert.equal(
    opening.text,
    seed,
    'Expected the isolated test worksheet. Stopping before any save.',
  )
  await exercise(t, (run) => run(post))
  const saved = await post('load')
  const history = await post('history')
  assert.ok(history.length > 0)
  assert.notEqual(saved.text, seed)
  assert.equal(await readFile(file, 'utf8'), saved.text)
  assert.equal(
    (await post('revision', { name: history.at(-1).name })).text,
    seed,
  )
  await start(true)
  const { post: reopened, opening: after } = await reconnect(port)
  assert.equal(after.workspace, opening.workspace)
  assert.equal(after.text, saved.text)
  assert.deepEqual(await reopened('history'), history)
  const { token } = await reopened('sync', { text: after.text })
  const { messages } = await reopened('diagnostics', { token })
  assert.deepEqual(
    messages.map((m) => m.message.trim()),
    ['8'],
  )
  assert.equal((await reopened('status')).engine, 'Lean 4.37.0')
}

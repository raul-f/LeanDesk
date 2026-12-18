import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export async function withDesk(run) {
  const { makeDesk } = await import('../../server/src/index.ts')
  const dir = await mkdtemp(join(tmpdir(), 'LeanDesk tests α '))
  const { server, shutdown } = makeDesk(dir)
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { post } = await connect(server.address().port)
    await run(post)
  } finally {
    await shutdown()
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    })
  }
}

// Cursor at the end of a matching code fragment. JS string offsets already
// count UTF-16 code units, including the supplementary character in case 08.
export function point(text, fragment) {
  const start = text.indexOf(fragment)
  assert.notEqual(start, -1, 'Missing cursor marker ' + fragment)
  assert.equal(
    text.lastIndexOf(fragment),
    start,
    'Ambiguous cursor marker ' + fragment,
  )
  const prefix = text.slice(0, start + fragment.length).split('\n')
  return { line: prefix.length - 1, character: prefix.at(-1).length }
}

export async function connect(
  port,
  {
    close = false,
    loadTimeout = 320000,
    writer = false,
    allowTakeover = true,
  } = {},
) {
  const url = 'http://127.0.0.1:' + port + '/api/'
  let workspace,
    auth,
    document,
    sequence = 0,
    renewed = Date.now()
  async function post(route, body = {}, status = 200) {
    if (auth && route !== 'access' && Date.now() - renewed > 10000) {
      renewed = Date.now()
      const state = await post('access', { mode: 'renew', ...auth })
      assert.equal(state.writer, true)
    }
    const res = await fetch(url + route, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Lean-Desk': '1',
        Origin: new URL(url).origin,
        ...(close ? { Connection: 'close' } : {}),
      },
      body: JSON.stringify({
        workspace,
        writer: auth,
        ...(route === 'sync' && auth
          ? { id: document, sequence: ++sequence }
          : {}),
        ...(route === 'save' && auth ? { auth, id: document } : {}),
        ...body,
      }),
      signal: AbortSignal.timeout(route === 'load' ? loadTimeout : 320000),
    })
    const data = await res.json()
    assert.equal(
      res.status,
      status,
      route + ' returned ' + JSON.stringify(data).slice(0, 300),
    )
    return data
  }
  const opening = await post('load')
  workspace = opening.workspace
  if (writer && opening.storage === 'postgres') {
    const client = crypto.randomUUID()
    let state = await post('access', { mode: 'open', client })
    if (!allowTakeover)
      assert.ok(
        state.writer,
        'The first client after a restart should be editable',
      )
    if (!state.writer)
      state = await post('access', {
        mode: 'take',
        client,
        generation: state.generation,
      })
    auth = { client, generation: state.generation }
    document = state.active
  }
  return { post, opening, auth }
}

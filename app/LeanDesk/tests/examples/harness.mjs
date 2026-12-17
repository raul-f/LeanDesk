import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeDesk } from '../../server/src/index.ts'

export async function withDesk(run) {
  const dir = await mkdtemp(join(tmpdir(), 'LeanDesk tests α '))
  const { server, shutdown } = makeDesk(dir)
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + server.address().port + '/api/'
    let workspace
    async function post(route, body = {}, status = 200) {
      const res = await fetch(url + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Lean-Desk': '1' },
        body: JSON.stringify({ workspace, ...body }),
        signal: AbortSignal.timeout(320000),
      })
      const data = await res.json()
      assert.equal(
        res.status,
        status,
        route + ' returned ' + JSON.stringify(data).slice(0, 300),
      )
      return data
    }
    workspace = (await post('load')).workspace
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

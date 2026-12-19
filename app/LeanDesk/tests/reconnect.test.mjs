import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { expect } from '@playwright/test'
import { reconnect, savedTextProbe } from './production.mjs'

async function localPort(t, reply) {
  const calls = []
  const server = createServer((req, res) => {
    calls.push(req.url)
    req.resume()
    reply(req, res, calls.length)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    const stopped = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await stopped
  })
  return { port: server.address().port, calls }
}

test('reconnect uses fresh sockets and recovers from TCP resets during load', async (t) => {
  const sockets = new Set()
  const { port, calls } = await localPort(t, (req, res, n) => {
    sockets.add(req.socket)
    assert.equal(req.headers.connection, 'close')
    if (n <= 2) return req.socket.resetAndDestroy()
    res.end(JSON.stringify({ workspace: 'restored', text: 'worksheet' }))
  })
  const { opening } = await reconnect(port)
  assert.deepEqual(opening, { workspace: 'restored', text: 'worksheet' })
  assert.deepEqual(calls, Array(3).fill('/api/load'))
  assert.equal(sockets.size, 3)
})

test('reconnect fails on an HTTP error without retrying', async (t) => {
  const { port, calls } = await localPort(t, (_, res) => {
    res.writeHead(503)
    res.end(JSON.stringify({ error: 'load rejected' }))
  })
  await assert.rejects(reconnect(port), /load rejected/)
  assert.equal(calls.length, 1)
})

test('reconnect never replays a save after an uncertain outcome', async (t) => {
  const { port, calls } = await localPort(t, (req, res, n) => {
    if (n === 1) return res.end(JSON.stringify({ workspace: 'fresh' }))
    req.socket.resetAndDestroy()
  })
  const { post } = await reconnect(port)
  await assert.rejects(post('save', { base: 'old', text: 'draft' }))
  assert.deepEqual(calls, ['/api/load', '/api/save'])
})

test('an unreachable replacement still fails after bounded retries', async (t) => {
  const { port, calls } = await localPort(t, (req) =>
    req.socket.resetAndDestroy(),
  )
  await assert.rejects(reconnect(port), /failed after 7 attempts/)
  assert.equal(calls.length, 7)
})

test('browser recovery probe survives a reset and waits for the exact saved text without claiming a lease', async (t) => {
  const sockets = new Set()
  const { port, calls } = await localPort(t, (req, res, n) => {
    sockets.add(req.socket)
    assert.equal(req.headers.connection, 'close')
    if (n === 1) return req.socket.resetAndDestroy()
    res.end(
      JSON.stringify({
        storage: 'postgres',
        workspace: 'test',
        text: n === 2 ? 'old' : '-- recovered',
      }),
    )
  })
  await expect
    .poll(() => savedTextProbe(port), { intervals: [20], timeout: 3000 })
    .toBe('-- recovered')
  assert.deepEqual(calls, Array(3).fill('/api/load'))
  assert.equal(sockets.size, 3)
})
test('browser recovery probe propagates HTTP errors and malformed replies', async (t) => {
  const { port, calls } = await localPort(t, (_, res, n) => {
    if (n === 1) {
      res.writeHead(503)
      res.end(JSON.stringify({ error: 'load rejected' }))
    } else res.end('not JSON')
  })
  await assert.rejects(savedTextProbe(port), /load rejected/)
  await assert.rejects(savedTextProbe(port), SyntaxError)
  assert.deepEqual(calls, ['/api/load', '/api/load'])
})

test('persistent resets cannot confirm an empty worksheet', async (t) => {
  const { port, calls } = await localPort(t, (req) =>
    req.socket.resetAndDestroy(),
  )
  await assert.rejects(
    expect
      .poll(() => savedTextProbe(port), { intervals: [30], timeout: 450 })
      .toBe(''),
  )
  assert.ok(calls.length > 0)
  assert.ok(calls.every((route) => route === '/api/load'))
})

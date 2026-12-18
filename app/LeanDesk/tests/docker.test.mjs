// Exercise the production image through its published port. Never point the
// write tests at a user-supplied URL or at the everyday Compose project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { verifyProduction } from './production.mjs'

test('Docker production image', async (t) => {
  const os = execFileSync('docker', ['info', '--format', '{{.OSType}}'], {
    encoding: 'utf8',
  }).trim()
  assert.equal(os, 'linux', 'Switch Docker Desktop to Linux containers.')
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  await once(socket, 'close')
  const project = 'leandesk-test-' + randomUUID()
  const dir = await mkdtemp(join(tmpdir(), 'LeanDesk Docker α '))
  const env = {
    ...process.env,
    LEANDESK_PORT: String(port),
    LEANDESK_DOCKER_DATA: dir,
    LEANDESK_DOCKER_USER:
      process.platform === 'linux' && process.getuid()
        ? process.getuid() + ':' + process.getgid()
        : '1000:1000',
  }
  // Let Node process socket closures while Compose replaces the container.
  async function compose(...args) {
    const child = spawn(
      'docker',
      ['compose', '-p', project, '-f', 'compose.yaml', ...args],
      { env, stdio: 'inherit' },
    )
    const [code, signal] = await once(child, 'close')
    if (code !== 0)
      throw new Error(
        'docker compose ' + args[0] + ' failed (' + (signal ?? code) + ')',
      )
  }
  let started = false
  try {
    await verifyProduction(t, dir, port, async (recreate) => {
      started = true
      await compose(
        'up',
        '--detach',
        '--wait',
        '--wait-timeout',
        '120',
        ...(recreate ? ['--force-recreate', '--no-build'] : ['--build']),
      )
      await compose(
        'exec',
        '-T',
        'leandesk',
        'node',
        '-e',
        "if (!process.getuid() || !require('fs').existsSync('/data/Practice/Workspace.lean')) process.exit(1)",
      )
      await compose('exec', '-T', 'leandesk', 'lean', '--version')
    })
    assert.ok(started)
  } catch (error) {
    if (started) {
      try {
        await compose('logs', '--tail', '80')
      } catch {}
    }
    throw error
  } finally {
    if (started) await compose('down', '--volumes', '--rmi', 'local')
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    })
  }
})

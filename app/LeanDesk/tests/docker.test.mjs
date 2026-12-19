// Exercise the production image through its published port. Never point the
// write tests at a user-supplied URL or at the everyday Compose project.
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { freePort } from './database-cluster.mjs'
import { verifyProduction } from './production.mjs'

test('Docker production image', async (t) => {
  const os = execFileSync('docker', ['info', '--format', '{{.OSType}}'], {
    encoding: 'utf8',
  }).trim()
  assert.equal(os, 'linux', 'Switch Docker Desktop to Linux containers.')
  const port = await freePort()
  const project = 'leandesk-test-' + randomUUID()
  const root = mkdtempSync(join(tmpdir(), 'LeanDesk backups '))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }))
  const env = {
    ...process.env,
    LEANDESK_BACKUP_ROOT: root,
    LEANDESK_PORT: String(port),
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
    await verifyProduction(t, port, async (recreate) => {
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
        "if (!process.getuid() || !require('fs').existsSync('/run/desk-key/password') || require('fs').existsSync('/data/Practice/Workspace.lean')) process.exit(1)",
      )
      await compose('exec', '-T', 'leandesk', 'lean', '--version')
    })
    assert.ok(started)
    const copies = readdirSync(root, { recursive: true })
    assert.ok(
      copies.some((n) => n.includes('before-restore-') && n.endsWith('.zip')),
    )
  } catch (error) {
    if (started) {
      try {
        await compose('logs', '--tail', '80')
      } catch {}
    }
    throw error
  } finally {
    if (started) await compose('down', '--volumes', '--rmi', 'local')
  }
})

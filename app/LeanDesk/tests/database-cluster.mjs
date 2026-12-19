// Always provision a new cluster. No connection URL, existing volume or
// database name can be supplied by the operator.
import { randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'

export async function freePort() {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  await once(socket, 'close')
  return port
}

export async function cluster(t) {
  const backupRoot = mkdtempSync(join(tmpdir(), 'LeanDesk backups '))
  t.after(() =>
    rmSync(backupRoot, { recursive: true, force: true, maxRetries: 5 }),
  )
  const port = await freePort()
  const host = '127.0.0.1'
  if (process.env.LEANDESK_TEST_PG_BIN === '1') {
    // Optional Linux verification with PostgreSQL binaries instead of Docker.
    const dir = mkdtempSync(join(tmpdir(), 'leandesk-pg-'))
    const data = join(dir, 'data')
    const password = randomBytes(32).toString('hex')
    const file = join(dir, 'admin')
    const admin = randomBytes(32).toString('hex')
    writeFileSync(file, admin, { mode: 0o600 })
    const env = { ...process.env }
    for (const k of Object.keys(env)) if (k.startsWith('PG')) delete env[k]
    const run = (command, args, opts = {}) =>
      execFileSync(command, args, { env, encoding: 'utf8', ...opts })
    let started = false
    const stop = () => {
      if (started) run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop'])
      started = false
    }
    t.after(() => {
      stop()
      rmSync(dir, { recursive: true, force: true })
    })
    run('initdb', [
      '-D',
      data,
      '-U',
      'postgres',
      '--no-locale',
      '-E',
      'UTF8',
      '--auth-host=scram-sha-256',
      '--auth-local=trust',
      '--pwfile=' + file,
    ])
    const start = () => {
      run('pg_ctl', [
        '-D',
        data,
        '-l',
        join(dir, 'pg.log'),
        '-o',
        '-h 127.0.0.1 -p ' + port + " -k ''",
        '-w',
        'start',
      ])
      started = true
    }
    start()
    const psql = (db, input) =>
      run(
        'psql',
        [
          '-X',
          '-h',
          host,
          '-p',
          String(port),
          '-U',
          'postgres',
          '-d',
          db,
          '-v',
          'ON_ERROR_STOP=1',
        ],
        { input, env: { ...env, PGPASSWORD: admin } },
      )
    psql('postgres', 'CREATE DATABASE leandesk;')
    psql(
      'leandesk',
      readFileSync('scripts/postgres.sql', 'utf8')
        .replace('`cat /run/desk-key/password`', password)
        .replace('/run/desk-key/initialized', join(dir, 'initialized')),
    )
    return { config: { port, host, password, backupRoot }, stop, start }
  }
  const project = 'leandesk-db-test-' + randomUUID()
  const compose = (...args) =>
    execFileSync(
      'docker',
      [
        'compose',
        '--project-name',
        project,
        '-f',
        'compose.yaml',
        '-f',
        'compose.native.yaml',
        ...args,
      ],
      {
        env: { ...process.env, LEANDESK_DB_PORT: String(port) },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    )
  t.after(() => compose('down', '--volumes', '--remove-orphans'))
  const start = () => compose('up', '--wait', '--wait-timeout', '120', 'db')
  const stop = () => compose('stop', 'db')
  start()
  const password = compose(
    'exec',
    '-T',
    'db',
    'cat',
    '/run/desk-key/password',
  ).trim()
  return { config: { port, host, password, backupRoot }, stop, start }
}

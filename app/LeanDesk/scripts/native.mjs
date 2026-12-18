import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { once } from 'node:events'

const [, , mode, ...args] = process.argv
const isolated = args.includes('--isolated')
const development = mode === 'dev'
const command = development
  ? ['--watch', '--import', 'tsx', 'scripts/dev.mjs']
  : ['server/dist/index.mjs']
const env = { ...process.env }
if (process.platform === 'win32') {
  const pathKey =
    Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'Path'
  env[pathKey] = join(homedir(), '.elan', 'bin') + ';' + env[pathKey]
}
delete env.LEANDESK_DB_PASSWORD

function provision() {
  if (process.platform === 'win32')
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'RemoteSigned',
        '-File',
        'scripts/desktop.ps1',
        '-Action',
        'Ready',
      ],
      { stdio: 'inherit' },
    )
  const project = isolated ? ['-p', 'leandesk-development'] : []
  const spec = [
    'compose',
    ...project,
    '-f',
    'compose.yaml',
    '-f',
    'compose.native.yaml',
  ]
  const compose = (parts, show = false) =>
    execFileSync('docker', [...spec, ...parts], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', show ? 'inherit' : 'pipe', 'inherit'],
    })?.trim()
  env.LEANDESK_DB_PORT = env.LEANDESK_DB_PORT || (isolated ? '55433' : '55432')
  if (
    !/^\d+$/.test(env.LEANDESK_DB_PORT) ||
    Number(env.LEANDESK_DB_PORT) < 1 ||
    Number(env.LEANDESK_DB_PORT) > 65535
  )
    throw Error('Invalid LEANDESK_DB_PORT.')
  if (compose(['ps', '--status', 'running', '-q', 'leandesk']))
    throw Error('Stop the Docker application before launching native LeanDesk.')
  compose(['up', '-d', '--wait', '--wait-timeout', '120', 'db'], true)
  const key = compose(['exec', '-T', 'db', 'cat', '/run/desk-key/password'])
  if (!/^[a-f0-9]{64}$/.test(key))
    throw Error('Unexpected database credentials.')
  env.LEANDESK_DB_PASSWORD = key
}

try {
  if (!development && !existsSync('server/dist/index.mjs'))
    throw Error('Run npm run build first.')
  if (!args.includes('--temporary') && !args.includes('--data')) provision()
  const child = spawn(
    process.execPath,
    [...command, ...args.filter((arg) => arg !== '--isolated')],
    { stdio: 'inherit', env },
  )
  delete env.LEANDESK_DB_PASSWORD
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'])
    process.once(signal, () => {
      // Console Ctrl+C already reaches a foreground child on Windows.
      if (process.platform !== 'win32' || signal !== 'SIGINT')
        child.kill(signal)
    })
  const [code, signal] = await once(child, 'exit')
  process.exitCode = code ?? (signal === 'SIGINT' ? 0 : 1)
} catch (error) {
  console.error(error.message)
  console.error(
    'For a temporary session with native Lean use npm start -- --temporary',
  )
  process.exitCode = 1
}

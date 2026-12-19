// npm supplies the CLI path even on Windows. Never spawn npm.cmd via a shell.
import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import {
  createReport,
  formatResult,
  reportPath,
  heading,
  summary,
} from './test-report.mjs'

mkdirSync('test-results', { recursive: true })
const work = mkdtempSync('test-results/.run-').replaceAll('\\', '/')
const results = createReport(work, reportPath, (row) =>
  console.log(formatResult(row)),
)
let tail = ''
function run(command, args, { env = {}, capture = false, receive } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    const remember = (chunk) => {
      tail = (tail + chunk).slice(-8000)
    }
    child.stderr.setEncoding('utf8').on('data', remember)
    if (receive) {
      createInterface({ input: child.stdout, crlfDelay: Infinity }).on(
        'line',
        (line) => {
          if (!receive(line)) remember(line + '\n')
        },
      )
    } else
      child.stdout.setEncoding('utf8').on('data', (chunk) => {
        if (capture) output += chunk
        else remember(chunk)
      })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (code !== 0)
        reject(
          Object.assign(Error(command + ' exited with ' + (signal ?? code)), {
            code,
          }),
        )
      else resolve(output.trim())
    })
  })
}
const npm = (args, env, receive) =>
  run(process.execPath, [process.env.npm_execpath, ...args], {
    env,
    receive,
  })
const docker = (...args) => run('docker', args, { capture: true })
async function step(name, fn) {
  const current = results.start(name)
  if (name.startsWith('test:')) console.log(heading(name))
  tail = ''
  let error
  try {
    await fn(current.receive)
  } catch (e) {
    error = e
  }
  return current.finish(error, tail)
}

const reporters = [
  '--test-reporter=spec',
  '--test-reporter-destination=stderr',
  '--test-reporter=./scripts/node-failures.mjs',
  '--test-reporter-destination=stdout',
]
function nodeSuite(name, receive) {
  const options = [process.env.NODE_OPTIONS, ...reporters]
    .filter(Boolean)
    .join(' ')
  return npm(['run', name], { NODE_OPTIONS: options }, receive)
}
async function mathlib(receive) {
  if (process.argv.includes('--native-mathlib'))
    return nodeSuite('test:mathlib', receive)
  // Use only the installed library. No Playground, backup bind or DB key.
  const spec = JSON.parse(
    await docker('compose', '-f', 'compose.yaml', 'config', '--format', 'json'),
  )
  const volume = spec.volumes.mathlib.name
  if (
    !volume ||
    !(await docker('volume', 'ls', '--format', '{{.Name}}'))
      .split(/\r?\n/)
      .includes(volume)
  )
    throw Error(
      'Prepare Docker Mathlib as described in DOCKER.md or use --native-mathlib.',
    )
  const image = await docker('build', '--quiet', '--target', 'runtime', '.')
  await run(
    'docker',
    [
      'run',
      '--rm',
      '--init',
      '--network',
      'none',
      '--read-only',
      '--tmpfs',
      '/tmp:mode=1777',
      '--mount',
      'type=volume,source=' + volume + ',target=/mathlib,readonly',
      image,
      'node',
      '--test',
      ...reporters,
      'tests/mathlib.test.mjs',
    ],
    { receive },
  )
}

async function main() {
  if (process.platform === 'win32') {
    process.env.PATH = join(homedir(), '.elan', 'bin') + ';' + process.env.PATH
    await step('Docker Desktop', () =>
      run('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy',
        'RemoteSigned',
        '-File',
        'scripts/desktop.ps1',
        '-Action',
        'Ready',
      ]),
    )
  }
  const setup =
    (await step('Install locked dependencies', () =>
      npm([
        'ci',
        '--include=dev',
        '--prefer-offline',
        '--no-audit',
        '--no-fund',
      ]),
    )) &&
    (await step('check', () => npm(['run', 'check']))) &&
    (await step('build', () => npm(['run', 'build'])))
  if (!setup) return
  await step('Native Lean', () => run('lean', ['--version']))
  await step('Chromium', () => {
    if (process.env.LEANDESK_CHROMIUM) {
      if (!existsSync(process.env.LEANDESK_CHROMIUM))
        throw Error('Check LEANDESK_CHROMIUM.')
    } else
      return run(process.execPath, [
        'node_modules/@playwright/test/cli.js',
        'install',
        'chromium',
      ])
  })
  const live = '--reporter=./scripts/live-reporter.mjs'
  await step('test:unit', (receive) =>
    npm(['run', 'test:unit', '--', live, '--includeTaskLocation'], {}, receive),
  )
  for (const name of [
    'lean',
    'reconnect',
    'examples',
    'browser',
    'db',
    'db:browser',
    'docker',
  ]) {
    const suite = 'test:' + name
    await step(suite, (receive) =>
      name === 'browser'
        ? npm(['run', suite, '--', live], {}, receive)
        : nodeSuite(suite, receive),
    )
  }
  await step('test:mathlib', mathlib)
}
try {
  await main()
  results.complete()
  console.log(summary(results.report.steps))
  if (results.report.status === 'failed') process.exitCode = 1
} finally {
  rmSync(work, { recursive: true, force: true })
}

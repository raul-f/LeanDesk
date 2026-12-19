// npm supplies the CLI path even on Windows. Never spawn npm.cmd via a shell.
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createReport, formatResult, reportPath } from './test-report.mjs'

mkdirSync('test-results', { recursive: true })
const work = mkdtempSync('test-results/.run-').replaceAll('\\', '/')
const results = createReport(work, reportPath, (row) =>
  console.log(formatResult(row)),
)
let tail = ''
function run(command, args, { env = {}, capture = false, save } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8')
      stream.on('data', (chunk) => {
        if (stream === child.stdout && (capture || save)) output += chunk
        else tail = (tail + chunk).slice(-8000)
      })
    }
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (save) {
        try {
          writeFileSync(save, output)
        } catch (e) {
          reject(e)
          return
        }
      }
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
const npm = (args, env) =>
  run(process.execPath, [process.env.npm_execpath, ...args], { env })
const docker = (...args) => run('docker', args, { capture: true })
async function step(name, fn, kind) {
  results.start(name)
  tail = ''
  const start = Date.now()
  const file = work + '/' + results.report.steps.length + '.json'
  let error
  try {
    await fn(file)
  } catch (e) {
    error = e
  }
  return results.finish(
    name,
    Math.round((Date.now() - start) / 100) / 10,
    error,
    kind,
    file,
    tail,
  )
}
function reporters(spec, failures) {
  return [
    '--test-reporter=spec',
    '--test-reporter-destination=' + spec,
    '--test-reporter=./scripts/node-failures.mjs',
    '--test-reporter-destination=' + failures,
  ]
}
function nodeSuite(name, file) {
  const options = [process.env.NODE_OPTIONS, ...reporters('stdout', file)]
    .filter(Boolean)
    .join(' ')
  return npm(['run', name], { NODE_OPTIONS: options })
}
async function mathlib(file) {
  if (process.argv.includes('--native-mathlib'))
    return nodeSuite('test:mathlib', file)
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
      ...reporters('stderr', 'stdout'),
      'tests/mathlib.test.mjs',
    ],
    { save: file },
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
  await step(
    'test:unit',
    (file) =>
      npm([
        'run',
        'test:unit',
        '--',
        '--reporter=default',
        '--reporter=json',
        '--includeTaskLocation',
        '--outputFile.json=' + file,
      ]),
    'vitest',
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
    if (name === 'browser')
      await step(
        suite,
        (file) =>
          npm(['run', suite, '--', '--reporter=list,json'], {
            PLAYWRIGHT_JSON_OUTPUT_FILE: file,
          }),
        'playwright',
      )
    else await step(suite, (file) => nodeSuite(suite, file), 'node')
  }
  await step('test:mathlib', mathlib, 'node')
}
try {
  await main()
  results.complete()
  if (results.report.status === 'failed') process.exitCode = 1
} finally {
  rmSync(work, { recursive: true, force: true })
}

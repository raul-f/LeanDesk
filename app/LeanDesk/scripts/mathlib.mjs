// No worksheet path is accepted here. Only a verified, complete directory
// becomes visible to LeanDesk. Existing environments stay usable during repair.
import { createHash, randomUUID } from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { execFileSync } from 'node:child_process'
import {
  environmentHome,
  installation,
  complete,
  pointer,
  toolchain,
  buildId,
} from './environment.mjs'

const home = environmentHome()
const hashes = JSON.parse(
  readFileSync(new URL('./mathlib-lock.json', import.meta.url), 'utf8'),
)
const id = 'm-' + randomUUID().replaceAll('-', '').slice(0, 12)
const root = join(home, id)
const ml = join(root, 'lib')
const cache = join(home, 'cache')
const win = process.platform === 'win32'
if (win)
  process.env.PATH = join(homedir(), '.elan', 'bin') + ';' + process.env.PATH
const env = { ...process.env, MATHLIB_CACHE_DIR: cache }
function run(cmd, args, cwd = root, out = 'inherit') {
  return execFileSync(win ? cmd + '.exe' : cmd, args, {
    cwd,
    env,
    windowsHide: true,
    stdio: ['ignore', out, 'inherit'],
    encoding: 'utf8',
  })
}
function save(path, content) {
  writeFileSync(
    path,
    typeof content === 'string'
      ? content
      : JSON.stringify(content, null, 2) + '\n',
    { flag: 'wx' },
  )
}
function unpack(name, repo, ref, target) {
  const expected = hashes[name]
  if (!/^[a-f0-9]{64}$/.test(expected) || !/^[-\w]+\/[-\w.]+$/.test(repo))
    throw Error('Unknown source ' + name)
  const archive = join(root, name + '.tgz')
  console.log('Downloading ' + name + '…')
  run('curl', [
    '-q',
    '--fail',
    '--silent',
    '--show-error',
    '--location',
    '--proto',
    '=https',
    '--retry',
    '3',
    '--connect-timeout',
    '30',
    '--output',
    archive,
    'https://codeload.github.com/' + repo + '/tar.gz/' + ref,
  ])
  if (
    createHash('sha256').update(readFileSync(archive)).digest('hex') !==
    expected
  )
    throw Error(
      'SHA-256 mismatch for ' +
        name +
        '. Check for an updated LeanDesk release before retrying.',
    )
  mkdirSync(target, { recursive: true })
  // Ignore a documentation symlink which requires privileges on Windows.
  run('tar', [
    '-xzf',
    name + '.tgz',
    '--strip-components=1',
    '--exclude=*/docs/README.md',
    '-C',
    target,
  ])
  rmSync(archive)
}
function install() {
  save(join(root, 'lean-toolchain'), toolchain + '\n')
  const version = run('lean', ['--version'], root, 'pipe')
  if (!/version 4\.37\.0[, ]/.test(version))
    throw Error('Lean 4.37.0 is required. Check Elan or rebuild the image.')
  run('lake', ['--version'])
  unpack('mathlib', 'leanprover-community/mathlib4', 'refs/tags/v4.37.0', ml)
  if (readFileSync(join(ml, 'lean-toolchain'), 'utf8').trim() !== toolchain)
    throw Error('Unexpected Mathlib toolchain')
  const { version: format, packages } = JSON.parse(
    readFileSync(join(ml, 'lake-manifest.json'), 'utf8'),
  )
  const deps = packages.map((p) => {
    const dir = join(ml, '.lake', 'packages', p.name)
    unpack(
      p.name,
      p.url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, ''),
      p.rev,
      dir,
    )
    return {
      name: p.name,
      type: 'path',
      dir,
      scope: p.scope,
      configFile: p.configFile,
      manifestFile: p.manifestFile,
      inherited: false,
    }
  })
  // Preserve upstream's manifest bytes for the official cache keys. Resolve
  // every dependency locally, including the ones transitively required.
  const overrides = join(root, 'local.json')
  save(overrides, { version: format, packages: deps })
  save(
    join(root, 'lakefile.toml'),
    'name = "LeanDesk"\n\n[[require]]\nname = "mathlib"\npath = "lib"\n',
  )
  save(join(root, 'lake-manifest.json'), {
    version: format,
    packagesDir: '.lake/packages',
    lakeDir: '.lake',
    name: 'LeanDesk',
    packages: [
      ...deps.map((p) => ({ ...p, inherited: true })),
      {
        name: 'mathlib',
        type: 'path',
        dir: ml,
        scope: '',
        inherited: false,
        configFile: 'lakefile.lean',
        manifestFile: 'lake-manifest.json',
      },
    ],
  })
  mkdirSync(join(root, 'Practice'))
  mkdirSync(cache, { recursive: true })
  console.log('Building the Mathlib cache utility…')
  const overridesArg = '--packages=' + overrides
  run('lake', [overridesArg, 'build', 'cache'], ml)
  console.log(
    'Fetching precompiled Mathlib. The archive has no Git remote. Using the official repository explicitly.',
  )
  run(
    'lake',
    [
      overridesArg,
      'env',
      join(ml, '.lake', 'build', 'bin', win ? 'cache.exe' : 'cache'),
      'get',
      '--repo=leanprover-community/mathlib4',
    ],
    ml,
  )
  console.log('Checking the complete library and Lake project…')
  if (!complete(root)) throw Error('Incomplete Mathlib installation')
  save(
    join(root, 'Verify.lean'),
    "module\nimport Mathlib\nexample (f : Nat → Nat) : f '' Set.univ = Set.range f := by\n  exact Set.image_univ\n",
  )
  run(
    'lake',
    ['setup-file', 'Verify.lean', '--no-build', '--no-cache'],
    root,
    'ignore',
  )
  run('lake', ['env', 'lean', 'Verify.lean'])
  save(join(root, 'ready'), buildId)
  const tmp = join(home, id + '.txt')
  save(tmp, id + '\n')
  renameSync(tmp, pointer())
}
function main() {
  const flags = process.argv.slice(2)
  if (flags.some((f) => f !== '--repair'))
    throw Error('Only --repair is supported.')
  if (installation() && !flags.length) {
    console.log('Mathlib 4.37.0 already prepared. Use --repair to rebuild.')
    return
  }
  mkdirSync(home, { recursive: true })
  const disk = statfsSync(home)
  const free = (disk.bavail * disk.bsize) / 2 ** 30
  console.log(
    'Installing Mathlib 4.37.0 in ' +
      root +
      ' (' +
      free.toFixed(1) +
      ' GiB free). Allow 12–15 GiB.',
  )
  if (free < 8)
    throw Error(
      'Insufficient space for a new environment. Free space or change LEANDESK_ENV_DIR.',
    )
  mkdirSync(root)
  try {
    install()
  } catch (error) {
    // Never remove an existing environment, even if a tool was interrupted.
    try {
      rmSync(root, { force: true, recursive: true, maxRetries: 3 })
    } catch {
      console.error('Incomplete staging directory: ' + root)
    }
    throw error
  }
  console.log('Mathlib 4.37.0 is ready. Select Mathlib in LeanDesk.')
}
try {
  main()
} catch (error) {
  console.error(
    'Mathlib setup failed. Check disk space, Lean, Lake, curl, tar and network access. Your worksheet is unchanged.\n' +
      error.message,
  )
  process.exitCode = 1
}

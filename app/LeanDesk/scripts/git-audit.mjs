// Read-only. Run after applying and committing the update. Requires Git and Node only.
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd,
  encoding: 'utf8',
}).trimEnd()
function git(args, input) {
  const r = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    input,
    maxBuffer: 256 * 1024 * 1024,
  })
  if (r.error) throw r.error
  if (r.status !== 0 && !(args[0] === 'check-ignore' && r.status === 1))
    throw Error(r.stderr || 'Git could not complete ' + args[0])
  return r.stdout
}
function paths(output) {
  return [...new Set(output.split('\0').filter(Boolean))].sort()
}
function report(title, list) {
  console.log('\n' + title + ' (' + list.length + ')')
  for (const name of list.slice(0, 30)) console.log('  ' + JSON.stringify(name))
  if (list.length > 30) console.log('  ... and ' + (list.length - 30) + ' more')
}
const list = (...args) =>
  paths(git(['ls-files', '-z', '--exclude-standard', ...args]))
const status = paths(
  git([
    '--no-optional-locks',
    'status',
    '--porcelain=v1',
    '--ignored=matching',
    '--untracked-files=normal',
    '--no-renames',
    '-z',
  ]),
)
const group = (prefix) =>
  status.filter((s) => s.startsWith(prefix)).map((s) => s.slice(3))
report('Untracked and visible to Git', group('?? '))
report('Ignored and untracked', group('!! '))
report(
  'Tracked paths matching current ignore rules',
  list('--cached', '--ignored'),
)
// NUL boundaries preserve spaces, Unicode and embedded newlines. Inspect deleted
// names too. A path that no longer exists can still have appeared in a commit.
const names = paths(
  git([
    'log',
    '--all',
    '--full-history',
    '--no-renames',
    '--format=',
    '--name-only',
    '-z',
  ]),
)
const historical = names.length
  ? paths(
      git(
        ['check-ignore', '--no-index', '-z', '--stdin'],
        names.join('\0') + '\0',
      ),
    )
  : []
report('Paths in available history matching current ignore rules', historical)
if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true')
  console.warn('Shallow clone. Older history is missing.')
console.log(
  '\nNo changes made. Only path names in local refs were checked. This does not scan file contents.',
)

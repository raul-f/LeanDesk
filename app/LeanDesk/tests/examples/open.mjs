// Start the production build on a separate port with a fresh disposable copy.
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { examples, tour } from './catalog.mjs'

const [choice = 'tour', port = '8766', ...extra] = process.argv.slice(2)
const item =
  choice === 'tour'
    ? { name: 'Tour.lean', text: tour }
    : examples.find((row) => row.id === choice.padStart(2, '0'))
if (
  !item ||
  extra.length ||
  !/^\d+$/.test(port) ||
  +port < 1 ||
  +port > 65535
) {
  throw Error('Usage: node tests/examples/open.mjs [tour|01–20] [port]')
}
const bundle = new URL('../../server/dist/index.mjs', import.meta.url)
if (
  !existsSync(bundle) ||
  !existsSync(new URL('../../client/dist/index.html', import.meta.url))
) {
  throw Error('Build LeanDesk first with npm run build.')
}
const root = mkdtempSync(join(tmpdir(), 'LeanDesk examples '))
const source = join(root, item.name)
writeFileSync(source, item.text, 'utf8')
console.log(
  'Opening ' +
    item.name +
    ' in a temporary workspace. Download any edits you want to keep.',
)
process.argv = [
  process.execPath,
  process.argv[1],
  '--port',
  port,
  '--data',
  join(root, 'data'),
  '--import',
  source,
  '--open',
]
await import(bundle.href)

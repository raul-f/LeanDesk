// Run against a fresh, disposable server with no PostgreSQL connection or app data.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { openManaged, serve } from '../server/dist/index.mjs'
import { installation } from '../scripts/environment.mjs'

// Sample only the Lean process tree. RSS includes shared pages once per
// process. It is a comparative measurement, not exclusive physical memory.
async function resident(pid) {
  if (process.platform === 'win32') {
    const command = `$all=Get-CimInstance Win32_Process
      $ids=@(${pid})
      do {
        $next=@($all | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | Select-Object -ExpandProperty ProcessId)
        $ids+=$next
      } while ($next.Count)
      ($all | Where-Object { $_.ProcessId -in $ids } | Measure-Object -Property WorkingSetSize -Sum).Sum`
    const { stdout } = await promisify(execFile)(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { timeout: 10000, windowsHide: true },
    )
    return Number(stdout.trim()) / 1048576
  }
  if (process.platform !== 'linux') return 0
  const children = new Map(),
    sizes = new Map()
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      const info = readFileSync('/proc/' + name + '/status', 'utf8')
      const parent = Number(/^PPid:\s*(\d+)/m.exec(info)?.[1])
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(Number(name))
      sizes.set(
        Number(name),
        Number(/^VmRSS:\s*(\d+)/m.exec(info)?.[1] ?? 0) / 1024,
      )
    } catch {} // a worker may already have exited
  }
  const tree = new Set([pid])
  let sum = 0
  for (const id of tree) {
    sum += sizes.get(id) ?? 0
    for (const child of children.get(id) ?? []) tree.add(child)
  }
  return sum
}

const full = process.argv.includes('--mathlib')
const project = full ? installation() : null
if (full && !project) throw Error('Prepare Mathlib for this launcher first.')
const args = process.argv.find((a) => a.startsWith('--limit='))
const limit = args ? Number(args.slice(8)) : 0
assert.ok(
  Number.isInteger(limit) && limit >= 0 && limit <= 8,
  'Use --limit=0 through --limit=8',
)
const ids = Array.from({ length: 10 }, () => randomUUID())
const managed = await openManaged(null)
const desk = serve(
  managed.store,
  managed.dir,
  managed.file,
  undefined,
  managed.close,
)
const { lean } = desk
desk.server.listen(0, '127.0.0.1')
await once(desk.server, 'listening')
let peak = 0,
  done = false
const sampler = (async () => {
  while (!done) {
    if (lean.child?.pid) {
      try {
        peak = Math.max(peak, await resident(lean.child.pid))
      } catch {
        return
      }
    }
    await delay(process.platform === 'win32' ? 500 : 100)
  }
})()
try {
  lean.select(project)
  lean.reconcile(new Set(ids), limit)
  console.log(
    full ? 'Alternating Core text and full Mathlib' : 'Core',
    '· limit',
    limit || 'automatic',
  )
  const results = []
  for (const n of [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 9, 7, 8, 9, 7, 8, 9, 7, 8, 9, 0,
  ]) {
    const id = ids[n]
    const warm = lean.loaded.includes(id)
    const source =
      (full && n % 2 ? 'import Mathlib\n' : '') + '#eval ' + (100 + n)
    const start = performance.now()
    const { token } = await lean.sync(source, undefined, id)
    const { messages } = await lean.diagnostics(token)
    const ms = Math.round(performance.now() - start)
    assert.deepEqual(
      messages.map((m) => m.message.trim()),
      [String(100 + n)],
    )
    assert.ok(lean.loaded.length <= (limit || 3))
    const row = { worksheet: n + 1, warm, ms, loaded: lean.loaded.length }
    results.push(row)
    console.log(row)
  }
  assert.equal(lean.generation, 1)
  const median = (rows) => {
    if (!rows.length) return 'n/a'
    rows.sort((a, b) => a - b)
    const i = Math.floor(rows.length / 2)
    return rows.length % 2 ? rows[i] : (rows[i - 1] + rows[i]) / 2
  }
  for (const warm of [false, true])
    console.log(
      warm ? 'Warm' : 'Cold',
      'median ms',
      median(results.filter((r) => r.warm === warm).map((r) => r.ms)),
    )
  await delay(500)
} finally {
  done = true
  await sampler
  console.log(
    'Highest sampled Lean process-tree RSS (MiB)',
    peak ? Math.round(peak) : 'unavailable',
  )
  await desk.shutdown()
}

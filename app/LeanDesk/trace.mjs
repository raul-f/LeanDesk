import {
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sha } from './workspace.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const before = (a, b) => a.line - b.line || a.character - b.character
const last = (a) => a[a.length - 1]
const helper = fileURLToPath(new URL('./TraceIndex.lean', import.meta.url))

// Keep the syntax parser warm. Results are ranges only, never proof states.
export class Parser {
  constructor(root) {
    this.root = root
    this.queue = []
  }
  close(reason = 'Trace parser stopped') {
    const proc = this.proc
    this.proc = null
    this.ready = null
    if (proc) {
      proc.stdin.end()
      proc.kill()
    }
    for (const q of this.queue.splice(0)) {
      clearTimeout(q.timer)
      q.reject(new Error(reason))
    }
  }
  warm() {
    if (this.ready) return this.ready
    // The empty request is a readiness probe. No worksheet is sent until
    // the helper has loaded its imports and initialized its grammar.
    const started = performance.now()
    this.launch()
    const probe = this.send('', 90000, 'Trace startup exceeded 90 seconds.')
    this.ready = probe
    probe.then(
      () => {
        console.log(
          'Trace parser ready in ' +
            Math.round(performance.now() - started) +
            ' ms',
        )
      },
      (e) => {
        if (this.ready === probe) this.close(e.message)
      },
    )
    return probe
  }
  launch() {
    const proc = spawn('lean', ['--run', helper], {
      cwd: this.root,
      windowsHide: true,
      stdio: 'pipe',
    })
    this.proc = proc
    let stderr = ''
    const fail = () => {
      if (this.proc === proc)
        this.close(
          stderr.slice(-250) ||
            'Cannot start the Lean syntax parser. Check TraceIndex.lean and the toolchain.',
        )
    }
    proc.on('error', fail)
    proc.on('exit', fail)
    proc.stdin.on('error', fail)
    proc.stderr.on('data', (b) => {
      stderr = (stderr + b).slice(-500)
    })
    createInterface({ input: proc.stdout, crlfDelay: Infinity }).on(
      'line',
      (line) => {
        if (this.proc !== proc) return
        const q = this.queue.shift()
        if (!q) return
        clearTimeout(q.timer)
        try {
          const result = JSON.parse(line)
          if (!Array.isArray(result)) throw new Error()
          q.resolve(result)
        } catch {
          q.reject(new Error('Trace could not read the proof structure.'))
        }
      },
    )
  }
  async parse(text, valid) {
    const startup = this.warm()
    await startup
    if (this.ready !== startup || !valid()) throw new Error('Superseded')
    return this.send(text, 20000, 'Reading the worksheet took over 20 seconds.')
  }
  send(text, timeout, reason) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.close(reason), timeout)
      this.queue.push({ resolve, reject, timer })
      this.proc.stdin.write(JSON.stringify(text) + '\n')
    })
  }
}

function selectBlock(blocks, point) {
  // Prefer the innermost by-proof. Header positions select the first proof
  // in their own declaration, never a proof in a different declaration.
  const contains = ({ steps }) =>
    before(steps[0].start, point) <= 0 && before(point, last(steps).end) <= 0
  return (
    blocks.findLast(contains) ??
    blocks.find(
      ({ command }) =>
        before(command.start, point) <= 0 && point.line <= command.end.line,
    )
  )
}
function label(lines, { start, end }) {
  const chunk = lines.slice(start.line, end.line + 1)
  chunk[chunk.length - 1] = last(chunk).slice(0, end.character)
  chunk[0] = chunk[0].slice(start.character)
  return chunk.join('\n')
}

// Persist only source ranges for one exact document. Always get all proof
// states from the live Lean server. A cache miss or I/O error is harmless.
const cacheLimit = 4 * 1024 * 1024
const indexProtocol = 'ranges-1:' + sha(readFileSync(helper))
function validRanges(blocks, lines) {
  const point = (p) =>
    Number.isSafeInteger(p?.line) &&
    p.line >= 0 &&
    p.line < lines.length &&
    Number.isSafeInteger(p.character) &&
    p.character >= 0 &&
    p.character <= lines[p.line].length
  const range = (r) =>
    point(r?.start) && point(r.end) && before(r.start, r.end) <= 0
  return (
    Array.isArray(blocks) &&
    blocks.every(
      (b) =>
        range(b?.command) &&
        Array.isArray(b.steps) &&
        b.steps.length > 0 &&
        b.steps.every(range),
    )
  )
}
class Index {
  constructor(root) {
    this.file = join(root, '.trace-index.json')
    this.prefix =
      indexProtocol +
      ':' +
      readFileSync(join(root, 'lean-toolchain'), 'utf8') +
      ':'
  }
  read(key, lines) {
    try {
      if (statSync(this.file).size > cacheLimit) return
      const entry = JSON.parse(readFileSync(this.file, 'utf8'))
      if (
        entry.key === key &&
        entry.checksum === sha(JSON.stringify(entry.blocks)) &&
        validRanges(entry.blocks, lines)
      )
        return entry.blocks
    } catch {
      /* The cache is optional. */
    }
  }
  write(key, blocks) {
    const temp = this.file + '.' + randomUUID() + '.tmp'
    try {
      const data = JSON.stringify({
        key,
        blocks,
        checksum: sha(JSON.stringify(blocks)),
      })
      if (Buffer.byteLength(data) > cacheLimit) return
      writeFileSync(temp, data, { flag: 'wx' })
      renameSync(temp, this.file)
    } catch {
      try {
        unlinkSync(temp)
      } catch {}
    }
  }
}

export class Trace {
  constructor(lean) {
    this.lean = lean
    this.parser = new Parser(lean.root)
    this.index = new Index(lean.root)
  }
  prepare() {
    this.parser.warm().catch(() => {})
  }
  async ranges(text, lines, version) {
    const key = sha(this.index.prefix + text)
    const saved = this.index.read(key, lines)
    if (saved) return saved
    const valid = () =>
      this.lean.version === version && this.lean.synced === text
    const blocks = await this.parser.parse(text, valid)
    if (valid()) this.index.write(key, blocks)
    return blocks
  }
  close() {
    this.parser.close()
    this.cache = null
  }
  async at(text, point, signal) {
    const lean = this.lean
    const version = lean.version
    const guard = () => {
      signal?.throwIfAborted()
      if (lean.synced !== text || version !== lean.version || !lean.child)
        throw new Error('Proof has changed.')
    }
    guard()
    if (this.cache?.version !== version) {
      const lines = text.split('\n')
      const parsed = this.ranges(text, lines, version)
      const cache = {
        version,
        parsed,
        steps: new Map(),
        lines,
      }
      this.cache = cache
      parsed.catch(() => {
        if (this.cache === cache) this.cache = null
      })
    }
    const cache = this.cache
    const blocks = await cache.parsed
    guard()
    const block = selectBlock(blocks, point)
    if (!block) return { steps: [], active: -1 }
    const steps = block.steps
    const active = Math.max(
      0,
      steps.findLastIndex((s) => before(s.end, point) <= 0),
    )
    const start = Math.max(0, Math.min(steps.length - 80, active - 39))
    const end = Math.min(steps.length, start + 80)
    const result = []
    for (let i = start; i < end; i += 6) {
      guard()
      const batch = await Promise.all(
        steps.slice(i, Math.min(i + 6, end)).map((s, j) => {
          if (cache.steps.has(s)) return cache.steps.get(s)
          const source = label(cache.lines, s)
          // At the end of a focused branch Lean can report zero local goals
          // even while another branch is pending. Query the next boundary there.
          const next = steps[i + j + 1]
          // If a "have" ends with a nested "by", the same end position
          // selects the inner proof. Move to the next outer boundary instead.
          const nestedEnd = blocks.some(
            (b) =>
              b !== block &&
              before(b.steps[0].start, s.start) > 0 &&
              before(last(b.steps).end, s.end) === 0,
          )
          const pos =
            next &&
            (nestedEnd || /^(?:·|case\b|case'|next\b|focus\b|\{)/u.test(source))
              ? next.start
              : s.end
          const row = lean
            .request(
              '$/lean/plainGoal',
              {
                textDocument: { uri: lean.uri },
                position: pos,
              },
              signal,
            )
            .then((r) => ({
              ...pos,
              source,
              lineStart: s.start.line,
              goals: r?.goals ?? null,
            }))
          row.then(
            (value) => cache.steps.set(s, value),
            () => {},
          )
          return row
        }),
      )
      result.push(...batch)
    }
    guard()
    return { steps: result, active: active - start, start, total: steps.length }
  }
}

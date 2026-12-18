import { WorkspaceProcesses } from './processes'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { Point, Range, Row, Output } from '@leandesk/shared'
import type { Lean, PlainGoal } from './lean'
import { app } from '../paths'
import {
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { sha } from '../storage/workspace'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

type Block = { command: Range; steps: Range[] }
type Pending = {
  timer: NodeJS.Timeout
  resolve: (b: Block[]) => void
  reject: (e: Error) => void
}
type Cache = {
  version: number
  parsed: Promise<Block[]>
  steps: Map<Range, Row>
  lines: string[]
}
const before = (a: Point, b: Point) =>
  a.line - b.line || a.character - b.character
const last = <T>(a: T[]) => a[a.length - 1]
const helper = join(app, 'lean', 'TraceIndex.lean')

// Keep the syntax parser warm. Results are ranges only, never proof states.
class NewImports extends Error {}
export class Parser {
  readonly root: string
  queue: Pending[]
  ready: Promise<Block[]> | null = null
  proc: ChildProcessWithoutNullStreams | null = null
  constructor(
    root: string,
    private readonly processes = new WorkspaceProcesses(),
    private readonly project = false,
  ) {
    this.root = root
    this.queue = []
  }
  close(reason = 'Trace parser stopped') {
    const proc = this.proc
    this.proc = null
    this.ready = null
    this.processes.stop(proc, this.project)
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
    const proc = spawn(
      this.project ? 'lake' : 'lean',
      this.project
        ? ['env', 'lean', '--run', helper, 'project']
        : ['--run', helper],
      {
        detached: this.project && process.platform !== 'win32',
        cwd: this.root,
        windowsHide: true,
        stdio: 'pipe',
      },
    )
    this.proc = this.processes.track(proc)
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
          if (result === 'restart') {
            q.reject(new NewImports('Imports changed.'))
            return
          }
          if (!Array.isArray(result)) throw new Error()
          q.resolve(result)
        } catch {
          const reason = this.project
            ? 'Trace could not load the imports. Check Messages, then retry.'
            : 'Trace could not read the proof structure.'
          q.reject(new Error(reason))
          if (this.project) this.close(reason)
        }
      },
    )
  }
  async parse(text: string, valid: () => boolean) {
    const startup = this.warm()
    await startup
    if (this.ready !== startup || !valid()) throw new Error('Superseded')
    if (!this.project)
      return this.send(
        text,
        20000,
        'Reading the worksheet took over 20 seconds.',
      )
    try {
      return await this.send(text, 120000, 'Trace timed out loading imports.')
    } catch (e) {
      if (!(e instanceof NewImports) || !valid() || this.ready !== startup)
        throw e
      this.close('Imports changed.')
      await this.warm()
      if (!valid()) throw new Error('Superseded')
      return this.send(text, 120000, 'Trace timed out loading imports.')
    }
  }
  send(text: string, timeout: number, reason: string): Promise<Block[]> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.close(reason), timeout)
      this.queue.push({ resolve, reject, timer })
      try {
        this.proc!.stdin.write(JSON.stringify(text) + '\n')
      } catch (error) {
        // A broken FIFO stream cannot safely match later replies to requests.
        this.close(
          error instanceof Error ? error.message : 'Trace disconnected.',
        )
      }
    })
  }
}

function selectBlock(blocks: Block[], point: Point) {
  // Prefer the innermost by-proof. Header positions select the first proof
  // in their own declaration, never a proof in a different declaration.
  const contains = ({ steps }: Block) =>
    before(steps[0].start, point) <= 0 && before(point, last(steps).end) <= 0
  return (
    blocks.findLast(contains) ??
    blocks.find(
      ({ command }) =>
        before(command.start, point) <= 0 && point.line <= command.end.line,
    )
  )
}
function label(lines: string[], { start, end }: Range) {
  const chunk = lines.slice(start.line, end.line + 1)
  chunk[chunk.length - 1] = last(chunk).slice(0, end.character)
  chunk[0] = chunk[0].slice(start.character)
  return chunk.join('\n')
}

// Persist only source ranges for one exact document. Always get all proof
// states from the live Lean server. A cache miss or I/O error is harmless.
const cacheLimit = 4 * 1024 * 1024
const indexProtocol = 'ranges-1:' + sha(readFileSync(helper))
function validRanges(blocks: Block[], lines: string[]) {
  const point = (p: Point) =>
    Number.isSafeInteger(p?.line) &&
    p.line >= 0 &&
    p.line < lines.length &&
    Number.isSafeInteger(p.character) &&
    p.character >= 0 &&
    p.character <= lines[p.line].length
  const range = (r: Range) =>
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
  readonly file: string
  readonly prefix: string
  constructor(root: string) {
    this.file = join(root, '.trace-index.json')
    this.prefix =
      indexProtocol +
      ':' +
      readFileSync(join(root, 'lean-toolchain'), 'utf8') +
      ':'
  }
  read(key: string, lines: string[]): Block[] | undefined {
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
  write(key: string, blocks: Block[]) {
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
  readonly lean: Lean
  parser: Parser
  readonly index: Index
  cache: Cache | null = null
  constructor(lean: Lean) {
    this.lean = lean
    this.parser = new Parser(lean.root, lean.processes)
    this.index = new Index(lean.root)
  }
  reconfigure() {
    this.close()
    this.parser = new Parser(
      this.lean.root,
      this.lean.processes,
      !!this.lean.project,
    )
  }
  prepare() {
    this.parser.warm().catch(() => {})
  }
  async ranges(text: string, lines: string[], version: number) {
    const key = sha(
      this.index.prefix + JSON.stringify(this.lean.project) + ':' + text,
    )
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
  async at(
    text: string,
    point: Point,
    signal?: AbortSignal,
  ): Promise<Output<'trace'>> {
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
      const cache: Cache = {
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
    if (!block) return { steps: [], active: -1, start: 0, total: 0 }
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
          if (cache.steps.has(s)) return cache.steps.get(s)!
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
            .request<PlainGoal>(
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

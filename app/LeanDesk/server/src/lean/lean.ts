import { WorkspaceProcesses } from './processes'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import {
  automaticLimit,
  hoverInfo,
  type Msg,
  type Point,
} from '@leandesk/shared'

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join } from 'node:path'

type Pending = {
  method: string
  cancel: (e: Error) => void
  resolve: (v: unknown) => void
  reject: (e: Error) => void
}
type Packet = {
  id?: number
  method?: string
  result?: unknown
  error?: { message: string }
  params?: unknown
}
type Diagnostics = {
  uri: string
  version?: number
  isIncremental?: boolean
  diagnostics: Msg[]
}
type BufferState = {
  id: string
  uri: string
  version: number
  text: string
  messages: Msg[]
}
export type PlainGoal = { goals: string[] } | null
// One language-server connection per workspace. Only the current process can publish results.
export class Lean {
  readonly processes = new WorkspaceProcesses()
  root: string
  private readonly buffers = new Map<string, BufferState>()
  private active?: BufferState
  private loading?: string
  private serial = 0
  private ticket = 0
  private limit = automaticLimit
  private failures = new Map<string, number[]>()
  get loaded() {
    return [...this.buffers.keys()].filter(Boolean)
  }
  get uri() {
    return this.active?.uri ?? pathToFileURL(this.file).href
  }
  get synced() {
    return this.active?.text ?? null
  }
  get messages() {
    return this.active?.messages ?? []
  }
  project: string | null = null
  pending: Map<number, Pending>
  seq: number
  ready: Promise<void> | null
  token: string | null
  version: number
  generation: number
  child: ChildProcessWithoutNullStreams | null
  problem: string
  constructor(
    readonly workspace: string,
    private readonly file: string,
  ) {
    this.root = workspace
    this.pending = new Map()
    this.seq = 0
    this.ready = null
    this.token = null
    this.version = 0
    this.generation = 0
    this.child = null
    this.problem = ''
  }
  select(project: string | null) {
    if (project === this.project) return
    this.stop('Superseded')
    this.project = project
    this.root = project ?? this.workspace
  }
  // Insertion order is least to most recently selected. Leaving the
  // active editor cancels its queries, but the worker may remain warm.
  private invalidate() {
    this.version++
    this.token = null
    for (const req of this.pending.values())
      if (req.method !== 'initialize') req.cancel(new Error('Superseded'))
  }
  deactivate() {
    if (this.active) {
      this.invalidate()
      this.active = undefined
    }
  }
  private drop(id: string) {
    if (this.loading === id) {
      this.ticket++
      this.loading = undefined
    }
    const doc = this.buffers.get(id)
    if (!doc) return
    if (this.active === doc) this.deactivate()
    this.buffers.delete(id)
    if (this.child)
      this.send({
        method: 'textDocument/didClose',
        params: { textDocument: { uri: doc.uri } },
      })
  }
  reconcile(allowed: Set<string>, limit: number) {
    this.limit = limit || automaticLimit
    if (this.loading && !allowed.has(this.loading)) this.drop(this.loading)
    for (const id of this.buffers.keys()) if (!allowed.has(id)) this.drop(id)
    this.trim()
  }
  private trim() {
    while (this.buffers.size > this.limit)
      this.drop(this.buffers.keys().next().value!)
  }
  retry() {
    this.failures.clear()
  }
  stop(reason = 'Lean stopped') {
    const proc = this.child
    this.child = null
    this.ready = null
    this.ticket++
    this.loading = undefined
    this.buffers.clear()
    this.active = undefined
    this.version++
    this.token = null
    this.problem = reason
    for (const p of this.pending.values()) p.reject(new Error(reason))
    this.pending.clear()
    this.processes.stop(proc, true)
  }
  send(data: object) {
    if (!this.child) throw new Error(this.problem || 'Lean offline')
    const body = JSON.stringify({ jsonrpc: '2.0', ...data })
    this.child.stdin.write(
      'Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body,
    )
  }
  request<T = unknown>(
    method: string,
    params: object,
    signal?: AbortSignal,
    timeout = 45000,
  ): Promise<T> {
    signal?.throwIfAborted()
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        this.pending.delete(id)
      }
      const cancel = (reason: Error) => {
        if (!this.pending.has(id)) return
        cleanup()
        reject(reason)
        // Local cancellation is final even if the transport has closed.
        try {
          this.send({ method: '$/cancelRequest', params: { id } })
        } catch {
          // Process exit and stream errors are handled separately.
        }
      }
      const abort = () => cancel(new Error('Superseded'))
      const timer = setTimeout(
        () =>
          cancel(
            Object.assign(
              new Error(
                method === 'textDocument/waitForDiagnostics'
                  ? 'Lean did not finish checking the file within five minutes. Try Restart Lean.'
                  : method === 'initialize'
                    ? 'Lean startup timed out. Check the terminal and retry.'
                    : 'Lean request timed out. Move the cursor or retry.',
              ),
              { status: 504 },
            ),
          ),
        timeout,
      )
      this.pending.set(id, {
        method,
        cancel,
        resolve: (v) => {
          cleanup()
          resolve(v as T)
        },
        reject: (e) => {
          cleanup()
          reject(e)
        },
      })
      signal?.addEventListener('abort', abort, { once: true })
      try {
        this.send({ id, method, params })
      } catch (error) {
        cleanup()
        reject(error)
      }
    })
  }
  receive(m: Packet) {
    if (m.method) {
      if (m.id != null) {
        const result =
          m.method === 'workspace/configuration'
            ? (m.params as { items: unknown[] }).items.map(() => null)
            : null
        this.send({ id: m.id, result })
      } else if (m.method === 'textDocument/publishDiagnostics') {
        const p = m.params as Diagnostics
        for (const doc of this.buffers.values()) {
          if (p.version !== doc.version) continue
          if (
            p.uri !== doc.uri &&
            !(
              process.platform === 'win32' &&
              p.uri?.startsWith('file:') &&
              fileURLToPath(p.uri).toLowerCase() ===
                fileURLToPath(doc.uri).toLowerCase()
            )
          )
            continue
          doc.messages = p.isIncremental
            ? [...doc.messages, ...p.diagnostics]
            : p.diagnostics
          break
        }
      }
      return
    }
    if (m.id == null) return
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.error) p.reject(new Error(m.error.message))
    else p.resolve(m.result)
  }
  start() {
    if (this.ready) return this.ready
    // Direct Lean startup relies on worker-side Lake discovery, which can
    // miss lake.exe on Windows. Let Lake supply the project paths explicitly.
    const project = this.project !== null
    const proc = spawn(
      project ? 'lake' : 'lean',
      project ? ['serve'] : ['--server'],
      {
        cwd: this.root,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: 'pipe',
      },
    )
    this.child = this.processes.track(proc)
    this.generation++
    this.problem = ''
    let buf = Buffer.alloc(0),
      log = ''
    const fail = (msg: string) => {
      if (this.child !== proc) return
      const id = this.loading ?? this.active?.id
      if (id) {
        const now = Date.now()
        const recent = (this.failures.get(id) ?? []).filter(
          (t) => now - t < 60000,
        )
        this.failures.set(id, [...recent, now])
      }
      this.stop(msg)
    }
    proc.once('error', (e) =>
      fail(
        'code' in e && e.code === 'ENOENT'
          ? project
            ? 'Lake not found. Check Elan and run lake --version, then restart LeanDesk.'
            : 'Lean not found. Install Lean with Elan, then restart the launcher.'
          : e.message,
      ),
    )
    proc.once('exit', (code) =>
      fail(
        log.trim().slice(-500) || 'Lean exited (' + code + '). Reconnecting…',
      ),
    )
    proc.stdin.on('error', (e) => fail(e.message))
    proc.stderr.on('data', (data) => {
      log = (log + data).slice(-2000)
    })
    proc.stdout.on('data', (chunk) => {
      if (proc !== this.child) return
      buf = Buffer.concat([buf, chunk])
      try {
        while (true) {
          const i = buf.indexOf('\r\n\r\n')
          if (i < 0) break
          const len = Number(
            /content-length:\s*(\d+)/i.exec(buf.toString('ascii', 0, i))?.[1],
          )
          if (!Number.isSafeInteger(len))
            throw new Error('Invalid Lean protocol message')
          if (buf.length < i + 4 + len) return
          const obj = JSON.parse(buf.toString('utf8', i + 4, i + 4 + len))
          buf = buf.subarray(i + 4 + len)
          this.receive(obj)
        }
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e))
      }
    })
    const rootUri = pathToFileURL(join(this.root)).href
    this.ready = this.request('initialize', {
      processId: process.pid,
      rootUri,
      capabilities: {
        textDocument: {
          publishDiagnostics: { versionSupport: true },
          hover: { contentFormat: ['markdown', 'plaintext'] },
        },
      },
      workspaceFolders: [{ name: 'LeanDesk', uri: rootUri }],
    })
      .then(() => {
        if (proc !== this.child) throw new Error('Lean restarted')
        this.send({ method: 'initialized', params: {} })
      })
      .catch((err) => {
        fail(err.message)
        throw err
      })
    return this.ready
  }
  async sync(text: string, signal?: AbortSignal, id = '') {
    const ticket = ++this.ticket
    this.loading = id
    const failures = this.failures.get(id)
    if (
      failures &&
      failures.length >= 3 &&
      Date.now() - failures.at(-3)! < 60000
    ) {
      this.loading = undefined
      this.deactivate()
      throw Object.assign(
        new Error(
          'Lean stopped repeatedly while checking this worksheet. Edit the source and use Restart Lean.',
        ),
        { status: 422 },
      )
    }
    const ready = this.start()
    try {
      await ready
      signal?.throwIfAborted()
      if (ticket !== this.ticket || this.ready !== ready)
        throw new Error('Superseded')
      let doc = this.buffers.get(id)
      if (this.active !== doc || !doc || doc.text !== text) {
        this.invalidate()
        this.token = randomUUID()
      }
      if (!doc || doc.text !== text) {
        const version = ++this.serial
        // A new incarnation gets its own URI, including after LRU eviction.
        // No worksheet source is ever written into the Lake project.
        const uri =
          doc?.uri ??
          pathToFileURL(
            id
              ? join(
                  this.root,
                  'Practice',
                  'Sheet' + id.replaceAll('-', '') + '_' + version + '.lean',
                )
              : this.project
                ? join(this.root, 'Practice', 'Workspace.lean')
                : this.file,
          ).href
        const opening = !doc
        doc = { id, uri, text, version, messages: [] }
        if (opening)
          this.send({
            method: 'textDocument/didOpen',
            params: {
              ...(this.project ? { dependencyBuildMode: 'never' } : {}),
              textDocument: { uri, version, text, languageId: 'lean4' },
            },
          })
        else
          this.send({
            method: 'textDocument/didChange',
            params: {
              textDocument: { uri, version },
              contentChanges: [{ text }],
            },
          })
      }
      this.active = doc
      this.buffers.delete(id)
      this.buffers.set(id, doc)
      this.trim()
      if (!this.token) throw new Error('Superseded')
      return { token: this.token, generation: this.generation }
    } finally {
      if (ticket === this.ticket) this.loading = undefined
    }
  }
  async hover(token: string, position: Point, signal: AbortSignal) {
    this.assertCurrent(token)
    const result = await this.request<unknown>(
      'textDocument/hover',
      { textDocument: { uri: this.uri }, position },
      signal,
      5000,
    )
    this.assertCurrent(token)
    return hoverInfo.parse(result)
  }
  async goal(token: string, position: Point, signal: AbortSignal) {
    this.assertCurrent(token)
    const result = await this.request<PlainGoal>(
      '$/lean/plainGoal',
      { textDocument: { uri: this.uri }, position },
      signal,
      this.project ? 150000 : 45000,
    )
    this.assertCurrent(token)
    return { goals: result?.goals ?? null }
  }
  async diagnostics(token: string, signal: AbortSignal) {
    this.assertCurrent(token)
    await this.request(
      'textDocument/waitForDiagnostics',
      { uri: this.uri, version: this.active!.version },
      signal,
      300000,
    )
    this.assertCurrent(token)
    return { messages: this.messages }
  }
  assertCurrent(token: string) {
    if (!token || this.token !== token || this.synced === null)
      throw new Error('Superseded')
    return this.synced
  }
}

import { WorkspaceProcesses } from './processes'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { hoverInfo, type Msg, type Point } from '@leandesk/shared'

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
export type PlainGoal = { goals: string[] } | null
// One language-server connection per workspace. Only the current process can publish results.
export class Lean {
  readonly processes = new WorkspaceProcesses()
  root: string
  uri: string
  project: string | null = null
  pending: Map<number, Pending>
  seq: number
  ready: Promise<void> | null
  synced: string | null
  messages: Msg[]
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
    this.uri = pathToFileURL(file).href
    this.pending = new Map()
    this.seq = 0
    this.ready = null
    this.synced = null
    this.messages = []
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
    // The editor sends the authoritative buffer via didOpen. Never mirror
    // personal data to the replaceable environment, even on a failed switch.
    this.uri = pathToFileURL(
      project ? join(project, 'Practice', 'Workspace.lean') : this.file,
    ).href
  }
  stop(reason = 'Lean stopped') {
    const proc = this.child
    this.child = null
    this.ready = null
    this.synced = null
    this.token = null
    this.problem = reason
    this.messages = []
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
        const matches =
          p.uri === this.uri ||
          (process.platform === 'win32' &&
            p.uri?.startsWith('file:') &&
            fileURLToPath(p.uri).toLowerCase() ===
              fileURLToPath(this.uri).toLowerCase())
        if (matches && (p.version == null || p.version === this.version)) {
          this.messages = p.isIncremental
            ? [...this.messages, ...p.diagnostics]
            : p.diagnostics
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
      if (this.child === proc) this.stop(msg)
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
  async sync(text: string, signal?: AbortSignal) {
    const ready = this.start()
    await ready
    signal?.throwIfAborted()
    if (this.ready !== ready) throw new Error('Lean restarted')
    if (this.synced !== text) {
      for (const req of this.pending.values())
        req.cancel(new Error('Superseded'))
      this.token = randomUUID()
      const version = ++this.version
      this.messages = []
      const doc = { uri: this.uri, version }
      if (this.synced == null)
        this.send({
          method: 'textDocument/didOpen',
          params: {
            ...(this.project ? { dependencyBuildMode: 'never' } : {}),
            textDocument: { ...doc, text, languageId: 'lean4' },
          },
        })
      else
        this.send({
          method: 'textDocument/didChange',
          params: { textDocument: doc, contentChanges: [{ text }] },
        })
      this.synced = text
    }
    if (!this.token) throw new Error('Superseded')
    return { token: this.token, generation: this.generation }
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
      { uri: this.uri, version: this.version },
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

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { join } from 'node:path'

// One language-server connection per workspace. Only the current process can publish results.
export class Lean {
  constructor(root, file) {
    this.root = root
    this.uri = pathToFileURL(file).href
    this.pending = new Map()
    this.seq = 0
    this.ready = null
    this.synced = null
    this.info = null
    this.messages = []
    this.token = null
    this.version = 0
    this.generation = 0
    this.child = null
    this.problem = ''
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
    if (proc?.pid && proc.exitCode === null) {
      if (process.platform === 'win32') {
        const kill = spawn(
          'taskkill.exe',
          ['/PID', String(proc.pid), '/T', '/F'],
          { windowsHide: true, stdio: 'ignore' },
        )
        kill.on('error', () => proc.kill())
      } else {
        try {
          process.kill(-proc.pid, 'SIGTERM')
        } catch {
          proc.kill()
        }
      }
    }
  }
  send(data) {
    if (!this.child) throw new Error(this.problem || 'Lean offline')
    const body = JSON.stringify({ jsonrpc: '2.0', ...data })
    this.child.stdin.write(
      'Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body,
    )
  }
  request(method, params, signal, timeout = 45000) {
    signal?.throwIfAborted()
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        this.pending.delete(id)
      }
      const cancel = (reason) => {
        if (!this.pending.has(id)) return
        cleanup()
        this.send({ method: '$/cancelRequest', params: { id } })
        reject(reason)
      }
      const abort = () => cancel(new Error('Superseded'))
      const timer = setTimeout(
        () =>
          cancel(
            Object.assign(
              new Error('Lean request timed out. Move the cursor or retry.'),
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
          resolve(v)
        },
        reject: (e) => {
          cleanup()
          reject(e)
        },
      })
      signal?.addEventListener('abort', abort, { once: true })
      this.send({ id, method, params })
    })
  }
  receive(m) {
    if (m.method) {
      if (m.id != null) {
        const result =
          m.method === 'workspace/configuration'
            ? m.params.items.map(() => null)
            : null
        this.send({ id: m.id, result })
      } else if (m.method === 'textDocument/publishDiagnostics') {
        const p = m.params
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
    const p = this.pending.get(m.id)
    if (!p) return
    this.pending.delete(m.id)
    if (m.error) p.reject(new Error(m.error.message))
    else p.resolve(m.result)
  }
  start() {
    if (this.ready) return this.ready
    const proc = spawn('lean', ['--server'], {
      cwd: this.root,
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: 'pipe',
    })
    this.child = proc
    this.generation++
    this.problem = ''
    let buf = Buffer.alloc(0),
      log = ''
    const fail = (msg) => {
      if (this.child === proc) this.stop(msg)
    }
    proc.once('error', (e) =>
      fail(
        e.code === 'ENOENT'
          ? 'Lean not found. Install Lean with Elan, then restart the launcher.'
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
        fail(e.message)
      }
    })
    const rootUri = pathToFileURL(join(this.root)).href
    this.ready = this.request('initialize', {
      processId: process.pid,
      rootUri,
      capabilities: {
        textDocument: { publishDiagnostics: { versionSupport: true } },
      },
      workspaceFolders: [{ name: 'LeanDesk', uri: rootUri }],
    })
      .then((result) => {
        if (proc !== this.child) throw new Error('Lean restarted')
        this.info = result.serverInfo
        this.send({ method: 'initialized', params: {} })
      })
      .catch((err) => {
        fail(err.message)
        throw err
      })
    return this.ready
  }
  async sync(text, signal) {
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
          params: { textDocument: { ...doc, text, languageId: 'lean4' } },
        })
      else
        this.send({
          method: 'textDocument/didChange',
          params: { textDocument: doc, contentChanges: [{ text }] },
        })
      this.synced = text
    }
    return { token: this.token, generation: this.generation }
  }
  async query(token, position, signal) {
    if (!token || token !== this.token) throw new Error('Superseded')
    const textDocument = { uri: this.uri }
    const result = position
      ? await this.request(
          '$/lean/plainGoal',
          { textDocument, position },
          signal,
        )
      : await this.request(
          'textDocument/waitForDiagnostics',
          { uri: this.uri, version: this.version },
          signal,
          300000,
        )
    if (token !== this.token) throw new Error('Superseded')
    return position
      ? { goals: result?.goals ?? null }
      : { messages: this.messages }
  }
}

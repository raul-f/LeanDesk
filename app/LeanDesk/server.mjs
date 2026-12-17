import { Trace } from './trace.mjs'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { openWorkspace, validate, app as root } from './workspace.mjs'
import { join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, execFile } from 'node:child_process'
import { Lean } from './lean.mjs'

if (process.platform === 'win32')
  process.env.PATH = join(homedir(), '.elan', 'bin') + ';' + process.env.PATH
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
}
export function makeDesk(dir = join(root, '..', 'LeanDesk-data'), source) {
  const store = openWorkspace(dir, source)
  const { file } = store
  dir = store.dir
  const lean = new Lean(dir, file)
  const trace = new Trace(lean)
  let engine = 'Lean 4'
  let engineProblem = ''
  function detect() {
    execFile(
      'lean',
      ['--version'],
      { cwd: dir, windowsHide: true, timeout: 120000 },
      (e, s, stderr) => {
        engineProblem = e
          ? e.code === 'ENOENT'
            ? 'Lean not found on PATH. Run the Windows launcher after installing Elan.'
            : stderr.trim().slice(-360) || e.message
          : ''
        if (!e) engine = 'Lean ' + (s.match(/version ([^, )]+)/)?.[1] || '4')
      },
    )
  }
  detect()
  const server = createServer(async (req, res) => {
    const json = (v, status = 200) => {
      if (res.writableEnded || res.destroyed) return
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
      })
      res.end(JSON.stringify(v))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    try {
      const host = req.headers.host,
        port = server.address()?.port
      if (
        !['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
        (req.headers.origin && req.headers.origin !== 'http://' + host)
      )
        return json({ error: 'Local requests only' }, 403)
      const path = req.url
      if (req.method === 'GET') {
        const asset = path === '/' ? 'index.html' : path.slice(1)
        if (!/^[\w.-]+$/.test(asset) || !types[extname(asset)])
          return json({}, 404)
        const target = join(root, 'dist', asset)
        if (!existsSync(target)) return json({}, 404)
        res.setHeader('Content-Type', types[extname(asset)])
        res.end(readFileSync(target))
        return
      }
      if (
        req.method !== 'POST' ||
        req.headers['x-lean-desk'] !== '1' ||
        req.headers['content-type'] !== 'application/json'
      )
        return json({}, 403)
      let data = '',
        size = 0
      req.setEncoding('utf8')
      for await (const block of req) {
        size += Buffer.byteLength(block)
        if (size > 6100000) return json({ error: 'Worksheet too large' }, 413)
        data += block
      }
      let arg
      try {
        arg = JSON.parse(data)
      } catch {
        return json({ error: 'Malformed JSON' }, 400)
      }
      if (!arg || typeof arg !== 'object' || Array.isArray(arg))
        return json({ error: 'Expected JSON object' }, 400)
      const status = {
        workspace: store.id,
        engine,
        online: !!lean.child,
        generation: lean.generation,
        token: lean.token,
        problem: engineProblem || lean.problem,
      }
      if (path === '/api/load') {
        const data = store.load()
        trace.prepare()
        return json({ ...status, ...data })
      }
      if (arg.workspace !== store.id)
        return json(
          {
            error:
              'The workspace has changed. Download your draft before reloading.',
          },
          409,
        )
      if (path === '/api/status')
        return json({ ...status, digest: store.load().digest })
      if (path === '/api/history') return json(store.history())
      if (path === '/api/revision')
        return json({ text: store.revision(arg.name) })
      if (path === '/api/save')
        return json({ digest: await store.save(arg.base, arg.text) })
      if (path === '/api/restart') {
        lean.stop('Restart requested')
        detect()
        return json({ ok: true })
      }
      const ctrl = new AbortController()
      res.on('close', () => {
        if (!res.writableFinished) ctrl.abort()
      })
      const signal = ctrl.signal
      try {
        if (path === '/api/sync')
          return json({
            ...(await lean.sync(validate(arg.text), signal)),
            engine,
          })
        if (['/api/goal', '/api/trace', '/api/diagnostics'].includes(path)) {
          if (!lean.child)
            return json({ error: 'Lean disconnected. Reconnecting…' }, 503)
          if (!arg.token || arg.token !== lean.token)
            return json({ error: 'Superseded' }, 412)
          if (path === '/api/diagnostics')
            return json(await lean.query(arg.token, null, signal))
          const { line, character } = arg
          if (
            ![line, character].every(
              (n) => Number.isSafeInteger(n) && n >= 0,
            ) ||
            character > (lean.synced.split('\n')[line]?.length ?? -1)
          )
            return json({ error: 'Invalid cursor position' }, 400)
          const point = { line, character }
          const result =
            path === '/api/goal'
              ? await lean.query(arg.token, point, signal)
              : await trace.at(lean.synced, point, signal)
          if (arg.token !== lean.token)
            return json({ error: 'Superseded' }, 412)
          return json(result)
        }
      } catch (e) {
        if (
          e.message === 'Superseded' ||
          signal.aborted ||
          (arg.token && lean.token && arg.token !== lean.token)
        )
          return json({ error: 'Superseded' }, 412)
        return json({ error: engineProblem || e.message }, e.status || 503)
      }
      return json({}, 404)
    } catch (e) {
      json({ error: e.message }, e.status || 500)
    }
  })
  server.on('close', () => {
    trace.close()
    lean.stop()
  })
  return { server, lean, file }
}
export function launch() {
  const option = (name) => {
    const i = process.argv.indexOf(name)
    if (i < 0) return undefined
    const v = process.argv[i + 1]
    if (!v || v.startsWith('--')) throw Error('Missing value for ' + name)
    return v
  }
  const port = Number(option('--port') || 8765)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid port')
  const { server, lean, file } = makeDesk(
    option('--data') || process.env.LEANDESK_DATA,
    option('--import'),
  )
  server.on('error', (err) => {
    console.error(
      err.code === 'EADDRINUSE'
        ? 'Port ' +
            port +
            ' is busy. Close the other launcher or run node server.mjs --port 8766'
        : err.message,
    )
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/'
    console.log(
      'Learning Lean  |  ' +
        url +
        '\nEditing ' +
        file +
        '\nKeep this window open. Press Ctrl+C to stop.',
    )
    if (process.argv.includes('--open') && process.platform === 'win32') {
      const child = spawn(
        'rundll32.exe',
        ['url.dll,FileProtocolHandler', url],
        { stdio: 'ignore', windowsHide: true },
      )
      child.on('error', () =>
        console.log('Open the URL above in your browser.'),
      )
      child.unref()
    }
  })
  function shutdown() {
    lean.stop()
    server.close()
    server.closeAllConnections()
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, shutdown)
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    launch()
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}

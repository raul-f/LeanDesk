import { Trace } from './trace.mjs'
import { createServer } from 'node:http'
import {
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
} from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, execFile } from 'node:child_process'
import { Lean } from './lean.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const sha = (text) => createHash('sha256').update(text).digest('hex')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
}
export function makeDesk(dir = root) {
  const file = join(dir, 'Practice', 'Workspace.lean')
  const lean = new Lean(dir, file)
  const trace = new Trace(lean)
  const read = () => readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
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
  function save(text) {
    const temp = file + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(temp, text, { flag: 'wx', flush: true })
      renameSync(temp, file)
    } finally {
      try {
        unlinkSync(temp)
      } catch {}
    }
  }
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
      let data = ''
      req.setEncoding('utf8')
      for await (const block of req) {
        data += block
        if (data.length > 2100000)
          return json({ error: 'Worksheet too large' }, 413)
      }
      const arg = JSON.parse(data)
      const text = read(),
        digest = sha(text)
      const status = {
        digest,
        engine,
        online: !!lean.child,
        generation: lean.generation,
        problem: engineProblem || lean.problem,
      }
      if (path === '/api/load') return json({ ...status, text })
      if (path === '/api/status') return json(status)
      if (path === '/api/restart') {
        trace.close()
        lean.stop('Restart requested')
        detect()
        return json({ ok: true })
      }
      if (arg.base !== digest) {
        if (path === '/api/save' && arg.text === text) return json({ digest })
        return json(
          {
            error:
              'File changed on disk. Keep a copy of your draft before reloading.',
          },
          409,
        )
      }
      if (path === '/api/save') {
        if (
          typeof arg.text !== 'string' ||
          arg.text.length > 1000000 ||
          arg.text.includes('\r')
        )
          return json(
            { error: 'Use a worksheet of up to one million characters.' },
            400,
          )
        if (text !== arg.text) save(arg.text)
        return json({ digest: sha(arg.text) })
      }
      if (path === '/api/goal' || path === '/api/trace') {
        const { line, character } = arg
        if (
          ![line, character].every((n) => Number.isSafeInteger(n) && n >= 0) ||
          character > (text.split('\n')[line]?.length ?? -1)
        )
          return json({ error: 'Invalid cursor position' }, 400)
        let state
        try {
          state =
            path === '/api/trace'
              ? await trace.at(text, { line, character })
              : await lean.inspect(text, { line, character })
        } catch (e) {
          return json({ error: engineProblem || e.message }, 503)
        }
        if (sha(read()) !== digest) return json({ error: 'Superseded' }, 409)
        return json({ ...state, engine, digest })
      }
      return json({}, 404)
    } catch (e) {
      json({ error: e.message }, 500)
    }
  })
  server.on('close', () => {
    trace.close()
    lean.stop()
  })
  return { server, lean }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { server, lean } = makeDesk()
  const preview = process.argv.includes('--preview')
  const flag = process.argv.indexOf('--port')
  const port = Number(
    flag >= 0
      ? process.argv[flag + 1]
      : preview
        ? process.env.PORT || 4173
        : 8765,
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
        join(root, 'Practice', 'Workspace.lean') +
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

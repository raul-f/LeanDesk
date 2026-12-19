import { maxArchive } from '@leandesk/shared'
import { Trace } from './lean/trace'
import { openManaged, settings } from './storage/managed'
import type { WorksheetStore } from './storage/store'
import { routes } from './api/routes'
import type { IncomingMessage, ServerResponse, Server } from 'node:http'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { openWorkspace } from './storage/workspace'
import { app as root } from './paths'
import { join, extname } from 'node:path'

import { spawn } from 'node:child_process'
import { Lean } from './lean/lean'

if (process.platform === 'win32')
  process.env.PATH = join(homedir(), '.elan', 'bin') + ';' + process.env.PATH
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
}
export type Frontend = (req: IncomingMessage, res: ServerResponse) => void
export function makeDesk(
  dir = join(root, '..', 'LeanDesk-data'),
  source?: string,
  frontend?: Frontend,
) {
  const store = openWorkspace(dir, source)
  return serve(store, store.dir, store.file, frontend)
}

export function serve(
  store: WorksheetStore,
  dir: string,
  file: string,
  frontend?: Frontend,
  dispose?: () => Promise<void>,
) {
  const lean = new Lean(dir, file)
  const trace = new Trace(lean)
  const dispatch = routes(store, lean, trace)
  let closing = false
  const server = createServer(async (req, res) => {
    const json = (v: unknown, status = 200) => {
      if (res.writableEnded || res.destroyed) return
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
      })
      res.end(JSON.stringify(v))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    if (!frontend)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      )
    try {
      const host = req.headers.host,
        address = server.address(),
        port = typeof address === 'object' ? address?.port : undefined
      if (
        !['127.0.0.1:' + port, 'localhost:' + port].includes(host ?? '') ||
        (req.headers.origin && req.headers.origin !== 'http://' + host)
      )
        return json({ error: 'Local requests only' }, 403)
      const path = req.url ?? ''
      if (req.method === 'GET') {
        if (frontend) return frontend(req, res)
        const asset = path === '/' ? 'index.html' : path.slice(1)
        if (!/^[\w.-]+$/.test(asset) || !types[extname(asset)])
          return json({}, 404)
        const target = join(root, 'client', 'dist', asset)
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
        if (
          size >
          (path === '/api/archive' ? (maxArchive * 4) / 3 + 2048 : 6100000)
        )
          return json(
            {
              error:
                path === '/api/archive'
                  ? 'Archive too large'
                  : 'Worksheet too large',
            },
            413,
          )
        data += block
      }
      let arg: unknown
      try {
        arg = JSON.parse(data)
      } catch {
        return json({ error: 'Malformed JSON' }, 400)
      }
      if (closing || res.destroyed)
        return json({ error: 'Server is closing' }, 503)
      const ctrl = new AbortController()
      res.on('close', () => {
        if (!res.writableFinished) ctrl.abort()
      })
      json(await dispatch(path, arg, ctrl.signal))
    } catch (error) {
      const e = error instanceof Error ? error : new Error(String(error))
      json(
        { error: e.message },
        'status' in e && typeof e.status === 'number' ? e.status : 500,
      )
    }
  })
  const closed = new Promise<void>((resolve) => {
    server.once('close', () => {
      closing = true
      trace.close()
      lean.stop()
      resolve()
    })
  })
  let finishing: Promise<void> | undefined
  function shutdown() {
    return (finishing ??= finish())
  }
  async function finish() {
    if (!closing) {
      closing = true
      server.close()
      server.closeAllConnections()
    }
    await closed
    try {
      await Promise.all([
        lean.processes.drain(),
        dispatch.expireLease().catch(() => {
          console.warn(
            'Could not expire editing lease. It will time out automatically.',
          )
        }),
      ])
    } finally {
      await dispose?.()
    }
  }
  return { server, lean, trace, file, shutdown }
}
export async function launch(dev?: (server: Server) => Promise<Frontend>) {
  const option = (name: string) => {
    const i = process.argv.indexOf(name)
    if (i < 0) return undefined
    const v = process.argv[i + 1]
    if (!v || v.startsWith('--')) throw Error('Missing value for ' + name)
    return v
  }
  // The Docker bridge forwards to the container interface. Only Compose
  // publishes a host port. Native launches and Vite stay on loopback.
  const container = !dev && process.env.LEANDESK_CONTAINER === '1'
  const port = Number(
    option('--port') || (container && process.env.LEANDESK_PORT) || 8765,
  )
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('Invalid port')
  let frontend: Frontend
  const legacy = option('--data')
  const temporary = process.argv.includes('--temporary')
  if (legacy && temporary) throw Error('Use either --data or --temporary.')
  if (option('--import') && !legacy)
    throw Error('Legacy --import needs an explicit --data directory.')
  const handler: Frontend | undefined = dev
    ? (req, res) => frontend(req, res)
    : undefined
  const managed = legacy
    ? undefined
    : await openManaged(temporary ? null : settings()).catch((error) => {
        throw Error(
          'Cannot open PostgreSQL. ' +
            error.message +
            ' Check Docker and the database service. For a temporary session use npm start -- --temporary.',
        )
      })
  const { server, shutdown, file } = managed
    ? serve(managed.store, managed.dir, managed.file, handler, managed.close)
    : makeDesk(legacy, option('--import'), handler)
  try {
    if (dev) frontend = await dev(server)
  } catch (error) {
    await shutdown()
    throw error
  }
  server.on('error', (err) => {
    void shutdown().catch(() => {})
    console.error(
      'code' in err && err.code === 'EADDRINUSE'
        ? 'Port ' +
            port +
            ' is busy. Stop the other launcher before starting this server.'
        : err.message,
    )
    process.exitCode = 1
  })
  server.listen(port, container ? '0.0.0.0' : '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + port + '/'
    console.log(
      'Learning Lean  |  ' +
        url +
        '\nEditing ' +
        (managed
          ? temporary
            ? 'a TEMPORARY worksheet. Download before closing.'
            : 'the PostgreSQL Playground'
          : file) +
        (container
          ? '\nUse docker compose down to stop a detached server.'
          : '\nKeep this window open. Press Ctrl+C to stop.'),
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
  function stop() {
    shutdown().catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
  }
  // A supervising Node process can request graceful shutdown over IPC
  // even on Windows, where child.kill() terminates the process directly.
  if (process.connected) process.once('disconnect', stop)
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, stop)
}

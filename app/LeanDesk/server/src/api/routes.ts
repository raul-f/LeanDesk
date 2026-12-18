import { requests, type Route, type Input, type Output } from '@leandesk/shared'
import type { WorksheetStore } from '../storage/store'
import { problem } from '../problem'
import { Lean } from '../lean/lean'
import { Trace } from '../lean/trace'
import { installation, pointer } from '../../../scripts/environment.mjs'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'

type Handlers = {
  [K in Route]: (
    arg: Input<K>,
    signal: AbortSignal,
  ) => Output<K> | Promise<Output<K>>
}
export function routes(store: WorksheetStore, lean: Lean, trace: Trace) {
  let engine = 'Lean 4',
    engineProblem = ''
  function detect() {
    const root = lean.root
    const probe = execFile(
      'lean',
      ['--version'],
      { cwd: lean.root, windowsHide: true, timeout: 120000 },
      (e, s, stderr) => {
        if (root !== lean.root) return
        engineProblem = e
          ? e.code === 'ENOENT'
            ? 'Lean not found on PATH. Install Elan.'
            : stderr.trim().slice(-360) || e.message
          : ''
        if (!e) engine = 'Lean ' + (s.match(/version ([^, )]+)/)?.[1] || '4')
      },
    )
    lean.processes.track(probe)
  }
  detect()
  function status() {
    return {
      workspace: store.id,
      engine,
      online: !!lean.child,
      generation: lean.generation,
      token: lean.token,
      problem: engineProblem || lean.problem,
    }
  }
  function cursor(arg: Input<'goal'>) {
    const text = lean.assertCurrent(arg.token)
    const { line, character } = arg
    if (character > (text.split('\n')[line]?.length ?? -1))
      throw problem(400, 'Invalid cursor position')
    return { text, point: { line, character } }
  }
  const handlers: Handlers = {
    async load() {
      const data = await store.load()
      if (!lean.project) trace.prepare()
      return {
        ...status(),
        ...data,
        storage: store.storage ?? 'file',
        mathlib: installation()
          ? 'ready'
          : existsSync(pointer())
            ? 'damaged'
            : 'missing',
        container: process.env.LEANDESK_CONTAINER === '1',
      }
    },
    async status() {
      try {
        const digest = store.digest
          ? await store.digest()
          : (await store.load()).digest
        return { ...status(), digest }
      } catch (error) {
        if (
          store.storage === 'postgres' &&
          error instanceof Error &&
          'status' in error &&
          error.status === 503
        )
          return { ...status(), digest: '', storageOffline: true }
        throw error
      }
    },
    history: () => store.history(),
    revision: async ({ name }) => ({ text: await store.revision(name) }),
    async save({ base, text, kind }) {
      return { digest: await store.save(base, text, kind) }
    },
    restart() {
      lean.stop('Restart requested')
      lean.select(null)
      trace.reconfigure()
      detect()
      return { ok: true }
    },
    async sync({ text, environment }, signal) {
      signal.throwIfAborted()
      const project =
        environment === 'mathlib' ? (lean.project ?? installation()) : null
      if (environment === 'mathlib' && !project)
        throw problem(
          422,
          'Mathlib is unavailable. Switch to Core or run Mathlib setup and refresh.',
        )
      if (lean.project !== project) {
        lean.select(project)
        trace.reconfigure()
        detect()
      }
      return { ...(await lean.sync(text, signal)), engine }
    },
    hover: (arg, signal) => lean.hover(arg.token, cursor(arg).point, signal),
    goal: (arg, signal) => lean.goal(arg.token, cursor(arg).point, signal),
    diagnostics: ({ token }, signal) => lean.diagnostics(token, signal),
    async trace(arg, signal) {
      const { text, point } = cursor(arg)
      const result = await trace.at(text, point, signal)
      lean.assertCurrent(arg.token)
      return result
    },
  }
  async function run<K extends Route>(
    name: K,
    body: unknown,
    signal: AbortSignal,
  ) {
    const parsed = requests[name].safeParse(body)
    if (!parsed.success) throw problem(400, 'Invalid request for ' + name)
    const arg = parsed.data as Input<K>
    if ('token' in arg) {
      if (!lean.child) throw problem(503, 'Lean disconnected. Reconnecting…')
    }
    try {
      return await handlers[name](arg, signal)
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err))
      if (
        signal.aborted ||
        e.message === 'Superseded' ||
        ('token' in arg && lean.token && arg.token !== lean.token)
      )
        throw problem(412, 'Superseded')
      if ('status' in e) throw e
      if ('token' in arg || name === 'sync')
        throw problem(503, engineProblem || e.message)
      throw e
    }
  }
  return (path: string, payload: unknown, signal: AbortSignal) => {
    const name = path.slice(5)
    if (!path.startsWith('/api/') || !Object.hasOwn(requests, name))
      throw problem(404, 'Unknown route')
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      throw problem(400, 'Expected JSON object')
    const { workspace, ...body } = payload as Record<string, unknown>
    if (name !== 'load' && workspace !== store.id)
      throw problem(
        409,
        'The workspace has changed. Download your draft before reloading.',
      )
    return run(name as Route, body, signal)
  }
}

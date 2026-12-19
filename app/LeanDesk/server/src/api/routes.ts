import {
  credentials,
  type Credentials,
  requests,
  type Route,
  type Input,
  type Output,
} from '@leandesk/shared'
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
      loaded: lean.loaded,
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
  const desk = store.playground
  function managed() {
    if (!desk) throw problem(400, 'This command needs PostgreSQL.')
    return desk
  }
  let owner: Credentials | undefined
  let generation = -1n
  let checks = new AbortController()
  let sequence = -1
  let revision = -1n
  let allowed = new Set<string>()
  function reconcile(board: Output<'access'>) {
    if (
      !board.writer ||
      BigInt(board.generation) !== generation ||
      BigInt(board.revision) < revision
    )
      return
    const changed = revision !== BigInt(board.revision)
    revision = BigInt(board.revision)
    allowed = new Set(board.tabs.filter((t) => !t.suspended).map((t) => t.id))
    lean.reconcile(allowed, board.limit)
    if (changed && !allowed.has(board.active)) lean.deactivate()
  }
  const handlers: Handlers = {
    async access(input) {
      const result = await managed().access(input)
      const next = BigInt(result.generation)
      if (
        next > generation ||
        (input.mode === 'release' &&
          input.client === owner?.client &&
          input.generation === owner.generation)
      ) {
        checks.abort()
        checks = new AbortController()
        lean.reconcile(new Set(), 0)
        allowed.clear()
        sequence = -1
        revision = -1n
        owner = undefined
        generation = next
      }
      if (result.writer && next === generation)
        owner = { client: input.client, generation: result.generation }
      reconcile(result)
      return result
    },
    async archive(input) {
      const reply = await managed().archive(input)
      if (
        input.mode === 'replace' &&
        generation === BigInt(input.auth.generation)
      ) {
        checks.abort()
        checks = new AbortController()
        owner = undefined
        allowed.clear()
        lean.reconcile(allowed, 0)
        lean.deactivate()
        revision = -1n
        sequence = -1
        generation++
      }
      return reply
    },
    preferences: (input) => managed().preferences(input),
    read: ({ id }) => managed().read(id),
    async change(input) {
      const board = await managed().change(input)
      reconcile(board)
      return board
    },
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
    async save(input) {
      if (desk) return { digest: await desk.save(input) }
      const { base, text, kind } = input
      return { digest: await store.save(base, text, kind) }
    },
    restart() {
      lean.retry()
      lean.stop('Restart requested')
      lean.select(null)
      trace.reconfigure()
      detect()
      return { ok: true }
    },
    async sync({ text, environment, id, sequence: order }, signal) {
      if (desk) {
        if (!id || order === undefined)
          throw problem(400, 'Refresh LeanDesk to use document checking.')
        if (order <= sequence) throw problem(412, 'Superseded')
        sequence = order
        if (!allowed.has(id))
          throw problem(412, 'Worksheet closed or checking suspended.')
      }
      signal.throwIfAborted()
      const project =
        desk || environment === 'mathlib'
          ? (lean.project ?? installation())
          : null
      if (!desk && environment === 'mathlib' && !project)
        throw problem(
          422,
          'Mathlib is unavailable. Switch to Core or run Mathlib setup and refresh.',
        )
      if (lean.project !== project) {
        lean.select(project)
        trace.reconfigure()
        detect()
      }
      const checked = await lean.sync(text, signal, id)
      return { ...checked, engine, id, sequence: order, loaded: lean.loaded }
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
    writer: unknown,
  ) {
    const parsed = requests[name].safeParse(body)
    if (!parsed.success) throw problem(400, 'Invalid request for ' + name)
    const arg = parsed.data as Input<K>
    if (desk && (name === 'sync' || name === 'restart' || 'token' in arg)) {
      const auth = credentials.safeParse(writer)
      const valid = () =>
        auth.success &&
        owner?.client === auth.data.client &&
        owner.generation === auth.data.generation
      if (!auth.success || !valid())
        throw problem(409, 'Only the editing client can control Lean.')
      const fence = checks.signal
      try {
        await desk.authorize(auth.data)
      } catch (e) {
        // Continue local checking during an outage only for the last known writer.
        if (!(e instanceof Error && 'status' in e && e.status === 503)) throw e
      }
      if (fence.aborted || !valid())
        throw problem(409, 'Editing rights changed.')
      signal = AbortSignal.any([signal, fence])
      signal.throwIfAborted()
    }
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
  const pendingAccess = new Set<Promise<unknown>>()
  function dispatch(path: string, payload: unknown, signal: AbortSignal) {
    const name = path.slice(5)
    if (!path.startsWith('/api/') || !Object.hasOwn(requests, name))
      throw problem(404, 'Unknown route')
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      throw problem(400, 'Expected JSON object')
    const { workspace, writer, ...body } = payload as Record<string, unknown>
    if (name !== 'load' && workspace !== store.id)
      throw problem(
        409,
        'The workspace has changed. Download your draft before reloading.',
      )
    const result = run(name as Route, body, signal, writer)
    if (name !== 'access') return result
    pendingAccess.add(result)
    return result.finally(() => {
      pendingAccess.delete(result)
    })
  }
  dispatch.expireLease = async () => {
    // Closing HTTP sockets does not cancel a transaction already in progress.
    await Promise.allSettled(pendingAccess)
    if (owner && desk) await desk.expireLease(owner)
  }
  return dispatch
}

import type { Environment, Msg, Output, Point } from '@leandesk/shared'
import { api, Conflict, explain, Superseded } from './api'
import { preference, setPreference } from './preferences'

export type Step = Point & { token: string; goals: string[] | null }
export type CheckState = {
  environment: Environment
  point: Point
  step?: Step
  messages: Msg[]
  checking: string
  problem: string
  engine: string
}

export function startChecking(
  first: Output<'load'>,
  editor: {
    text: () => string
    point: () => Point
    mark: (messages: Msg[]) => void
  },
  emit: (patch: Partial<CheckState>) => void,
  state: () => CheckState,
  conflict: (error: Error) => void,
) {
  const pref = 'environment.' + first.workspace
  let environment: Environment =
    first.mathlib === 'ready' && preference(pref, 'core') === 'mathlib'
      ? 'mathlib'
      : 'core'
  let disposed = false,
    syncTimer = 0,
    goalTimer = 0
  let token = '',
    generation = -1,
    disconnected = false
  let documentRequest = new AbortController(),
    cursorRequest = new AbortController()
  function failed(e: unknown) {
    if (e instanceof Conflict) {
      conflict(e)
      return
    }
    if (e instanceof Superseded) {
      emit({
        problem: 'Proof state changed. Move the cursor to refresh.',
        step: undefined,
      })
      token = ''
      return
    }
    emit({ problem: explain(e), step: undefined })
  }
  function requestGoal(delay = 95) {
    cursorRequest.abort()
    cursorRequest = new AbortController()
    clearTimeout(goalTimer)
    const { signal } = cursorRequest,
      point = editor.point()
    // Preserve the last verified position only within this document token.
    // sync(), restart and failures discard it before a new revision can render.
    emit({ point, problem: '' })
    const view = state()
    if (
      !token ||
      (view.step?.token === token &&
        view.step.line === point.line &&
        view.step.character === point.character)
    )
      return
    const current = token
    goalTimer = window.setTimeout(async () => {
      try {
        const r = await api('goal', { token: current, ...point }, signal)
        if (!signal.aborted && current === token)
          emit({ step: { ...point, token: current, goals: r.goals } })
      } catch (e) {
        if (!signal.aborted) failed(e)
      }
    }, delay)
  }
  async function diagnostics(current: string, signal: AbortSignal) {
    try {
      const r = await api('diagnostics', { token: current }, signal)
      if (signal.aborted || current !== token) return
      editor.mark(r.messages)
      emit({ messages: r.messages, checking: '' })
    } catch (e) {
      if (signal.aborted) return
      if (e instanceof Conflict) conflict(e)
      emit({
        checking:
          e instanceof Superseded
            ? 'Check interrupted.'
            : 'Check incomplete. ' + explain(e),
      })
    }
  }
  function sync(delay = 0) {
    if (disposed) return
    documentRequest.abort()
    cursorRequest.abort()
    clearTimeout(syncTimer)
    clearTimeout(goalTimer)
    documentRequest = new AbortController()
    const { signal } = documentRequest
    token = ''
    editor.mark([])
    emit({
      step: undefined,
      point: editor.point(),
      messages: [],
      checking: 'Checking file…',
      problem: '',
    })
    syncTimer = window.setTimeout(async () => {
      try {
        const r = await api(
          'sync',
          { text: editor.text(), environment },
          signal,
        )
        if (signal.aborted) return
        token = r.token
        generation = r.generation
        disconnected = false
        emit({ engine: r.engine })
        void diagnostics(token, signal)
        requestGoal(0)
      } catch (e) {
        if (!signal.aborted) {
          failed(e)
          emit({ checking: 'Check incomplete.' })
          disconnected = !(e instanceof Conflict || e instanceof Superseded)
        }
      }
    }, delay)
  }

  emit({ environment })
  return {
    sync,
    current: () => ({ token, signal: documentRequest.signal }),
    cursor() {
      const view = state()
      if (!token && (view.problem || view.checking === 'Check incomplete.'))
        sync()
      else requestGoal()
    },
    observe(s: Output<'status'>) {
      const view = state()
      if (
        disconnected ||
        (!token && !view.problem && view.checking === 'Check incomplete.') ||
        (!s.online && !!view.problem) ||
        (token && (!s.online || s.generation !== generation))
      ) {
        disconnected = false
        sync()
      } else if (s.engine !== view.engine) emit({ engine: s.engine })
    },
    offline(e: unknown) {
      disconnected = true
      emit({
        problem: explain(e),
        step: undefined,
        checking: 'Check interrupted.',
      })
    },
    selectEnvironment(name: Environment) {
      if (
        disposed ||
        environment === name ||
        (name === 'mathlib' && first.mathlib !== 'ready')
      )
        return false
      environment = name
      setPreference(pref, name)
      emit({ environment, step: undefined })
      sync()
      return true
    },
    async restart() {
      documentRequest.abort()
      cursorRequest.abort()
      clearTimeout(goalTimer)
      clearTimeout(syncTimer)
      token = ''
      documentRequest = new AbortController()
      const { signal } = documentRequest
      emit({ step: undefined, problem: '', checking: 'Restarting…' })
      try {
        await api('restart')
        if (!signal.aborted) sync()
      } catch (e) {
        if (signal.aborted) return
        failed(e)
        disconnected = true
      }
    },
    dispose() {
      disposed = true
      documentRequest.abort()
      cursorRequest.abort()
      clearTimeout(goalTimer)
      clearTimeout(syncTimer)
    },
  }
}

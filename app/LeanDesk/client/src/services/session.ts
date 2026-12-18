import { create, mark } from '../features/editor/editor'
import { attachHover } from '../features/editor/hover'
import type {
  Point,
  Msg,
  Output,
  SaveKind,
  Environment,
} from '@leandesk/shared'
import { api, Conflict, Superseded } from './api'
export type Step = Point & { token: string; goals: string[] | null }
export type View = {
  environment: Environment
  mathlib: NonNullable<Output<'load'>['mathlib']>
  container: boolean
  point: Point
  step?: Step
  messages: Msg[]
  saved: string
  checking: string
  problem: string
  storageError: string
  engine: string
  conflict: boolean
  dirty: boolean
  recovery: number
}
export const initial: View = {
  environment: 'core',
  mathlib: 'missing',
  container: false,
  point: { line: 0, character: 0 },
  messages: [],
  saved: 'Opening…',
  checking: 'Checking file…',
  problem: '',
  storageError: '',
  engine: 'Lean 4',
  conflict: false,
  dirty: false,
  recovery: 0,
}
export function warning(storage: string, problem: string) {
  if (
    problem &&
    (storage === problem || storage === problem + ' Retrying save.')
  )
    return storage
  return [storage, problem].filter(Boolean).join(' ')
}
function explain(err: unknown) {
  return err instanceof TypeError
    ? 'Local server unavailable. Check the terminal.'
    : String((err as Error).message).slice(-500)
}
export type Draft = { key: string; text: string; base: string; time: number }
export function start(
  el: HTMLElement,
  first: Output<'load'>,
  update: (v: View) => void,
) {
  const workspace = first.workspace
  const pref = 'desk.environment.' + workspace
  let environment: Environment = 'core'
  try {
    if (first.mathlib === 'ready' && localStorage.getItem(pref) === 'mathlib')
      environment = 'mathlib'
  } catch {}
  let base = first.digest,
    disk = first.text,
    view: View = {
      ...initial,
      engine: first.engine,
      environment,
      mathlib: first.mathlib ?? 'missing',
      container: !!first.container,
    }
  let disposed = false
  let saving = false,
    beat = false,
    retry = 0,
    saveTimer = 0,
    syncTimer = 0,
    goalTimer = 0
  let token = '',
    generation = -1,
    disconnected = false
  let documentRequest = new AbortController(),
    cursorRequest = new AbortController()
  function emit(p: Partial<View>) {
    if (disposed) return
    view = { ...view, ...p }
    update(view)
  }
  const prefix = 'desk.draft.' + workspace + '.',
    own = prefix + crypto.randomUUID()
  const drafts: Draft[] = []
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      const d = JSON.parse(localStorage.getItem(key) || 'null')
      if (typeof d?.text === 'string' && d.text === disk) {
        localStorage.removeItem(key)
        continue
      }
      if (typeof d?.text === 'string' && d.text !== disk)
        drafts.push({ ...d, key })
    }
    drafts.sort((a, b) => b.time - a.time)
  } catch {
    emit({
      storageError: 'Browser recovery unavailable. Keep a downloaded copy.',
    })
  }
  let restoring: Draft | undefined
  function forget(draft: Draft) {
    const current = localStorage.getItem(draft.key)
    if (current && JSON.parse(current).time === draft.time)
      localStorage.removeItem(draft.key)
    const index = drafts.indexOf(draft)
    if (index >= 0) drafts.splice(index, 1)
    emit({ recovery: drafts.length })
  }
  function stash(text?: string) {
    try {
      if (text === undefined) localStorage.removeItem(own)
      else
        localStorage.setItem(
          own,
          JSON.stringify({ base, text, time: Date.now() }),
        )
    } catch {
      emit({
        storageError: 'Browser recovery unavailable. Keep a downloaded copy.',
      })
    }
  }
  const autosaveDelay = 1500
  let editedAt = 0
  let nextSave: SaveKind = 'auto'
  const ed = create(el, disk, () => void save('manual'))
  attachHover(ed, () => ({ token, signal: documentRequest.signal }))
  const pos = (): Point => {
    const p = ed.getPosition()!
    return { line: p.lineNumber - 1, character: p.column - 1 }
  }
  function jump(point: Point) {
    const p = { lineNumber: point.line + 1, column: point.character + 1 }
    ed.setPosition(p)
    ed.revealPositionInCenterIfOutsideViewport(p)
    ed.focus()
  }
  function conflict(e: Error) {
    clearTimeout(saveTimer)
    emit({
      saved: 'Saving paused',
      conflict: true,
      storageError: e.message + ' Download your draft before reloading.',
    })
  }
  function planSave(delay: number) {
    clearTimeout(saveTimer)
    if (!disposed && !view.conflict) saveTimer = window.setTimeout(save, delay)
  }
  // Serialize writes. An acknowledged save may already be behind the editor.
  async function save(kind: SaveKind = 'auto') {
    if (kind !== 'auto') nextSave = kind
    if (saving || view.conflict || disposed) return
    const intent = nextSave
    nextSave = 'auto'
    clearTimeout(saveTimer)
    const text = ed.getValue()
    saving = true
    try {
      if (text !== disk) {
        emit({ saved: 'Saving…' })
        const r = await api('save', { text, base, kind: intent })
        if (disposed) return
        disk = text
        base = r.digest
      }
      if (restoring && restoring.text === disk) {
        try {
          forget(restoring)
        } catch {
          /* Keep the original draft if storage is unavailable. */
        }
        restoring = undefined
      }
      retry = 0
      if (ed.getValue() === disk) {
        nextSave = 'auto'
        stash()
        emit({
          saved: 'Saved',
          dirty: false,
          storageError: view.storageError.startsWith('Browser')
            ? view.storageError
            : '',
        })
      } else {
        stash(ed.getValue())
        planSave(
          nextSave === 'auto'
            ? Math.max(0, autosaveDelay - (performance.now() - editedAt))
            : 0,
        )
      }
    } catch (e) {
      if (e instanceof Conflict) conflict(e)
      else {
        if (intent !== 'auto') nextSave = intent
        emit({ saved: 'Unsaved', storageError: explain(e) + ' Retrying save.' })
        planSave(Math.min(10000, 800 * 2 ** retry++))
      }
    } finally {
      saving = false
    }
  }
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
      point = pos()
    // Preserve the last verified position only within this document token.
    // sync(), restart and failures discard it before a new revision can render.
    emit({ point, problem: '' })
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
      mark(ed, r.messages)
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
    mark(ed, [])
    emit({
      step: undefined,
      point: pos(),
      messages: [],
      checking: 'Checking file…',
      problem: '',
    })
    syncTimer = window.setTimeout(async () => {
      try {
        const r = await api(
          'sync',
          { text: ed.getValue(), environment },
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
  if (
    /^-- Equality under composition\n/.test(disk) &&
    disk.split('\n')[6]?.trim() === 'rw [h₁]'
  )
    jump({ line: 6, character: disk.split('\n')[6].length })
  else ed.focus()
  ed.onDidChangeModelContent(() => {
    stash(ed.getValue())
    emit({ dirty: true, saved: view.conflict ? 'Saving paused' : 'Unsaved' })
    editedAt = performance.now()
    planSave(autosaveDelay)
    sync(175)
  })
  ed.onDidChangeCursorPosition(() => {
    if (!token && (view.problem || view.checking === 'Check incomplete.'))
      sync()
    else requestGoal()
  })
  function beforeUnload(e: BeforeUnloadEvent) {
    if (view.dirty || saving) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  const ticker = window.setInterval(async () => {
    if (beat || view.conflict) return
    beat = true
    const previous = base,
      request = documentRequest
    try {
      const s = await api('status')
      if (previous === base && !saving && !view.dirty && s.digest !== base) {
        conflict(new Conflict('The worksheet changed on disk.'))
        return
      }
      if (request !== documentRequest) return
      if (
        disconnected ||
        (!s.online && !!view.problem) ||
        (token && (!s.online || s.generation !== generation))
      ) {
        disconnected = false
        sync()
      } else if (s.engine !== view.engine) emit({ engine: s.engine })
    } catch (e) {
      if (e instanceof Conflict) conflict(e)
      else if (request === documentRequest) {
        disconnected = true
        emit({
          problem: explain(e),
          step: undefined,
          checking: 'Check interrupted.',
        })
      }
    } finally {
      beat = false
    }
  }, 2200)
  emit({ saved: 'Saved', recovery: drafts.length })
  sync()
  return {
    ed,
    jump,
    drafts,
    forget,
    dispose() {
      disposed = true
      documentRequest.abort()
      cursorRequest.abort()
      for (const timer of [saveTimer, goalTimer, syncTimer]) clearTimeout(timer)
      clearInterval(ticker)
      window.removeEventListener('beforeunload', beforeUnload)
      ed.dispose()
    },
    restore: (text: string, draft?: Draft) => {
      if (view.dirty || view.conflict || saving) return false
      restoring = draft
      ed.pushUndoStop()
      ed.executeEdits('history', [
        { range: ed.getModel()!.getFullModelRange(), text },
      ])
      ed.pushUndoStop()
      void save('restore')
      return true
    },
    selectEnvironment: (name: Environment) => {
      if (
        disposed ||
        name === environment ||
        (name === 'mathlib' && view.mathlib !== 'ready')
      )
        return
      environment = name
      try {
        localStorage.setItem(pref, name)
      } catch {}
      // Invalidate proof state immediately. Leave Monaco, undo and saves alone.
      view = { ...view, environment }
      sync()
      ed.focus()
    },
    restart: async () => {
      documentRequest.abort()
      cursorRequest.abort()
      clearTimeout(goalTimer)
      clearTimeout(syncTimer)
      token = ''
      emit({ step: undefined, problem: '', checking: 'Restarting…' })
      try {
        await api('restart')
        sync()
      } catch (e) {
        failed(e)
        disconnected = true
      }
    },
    reload: () => {
      emit({ dirty: false })
      location.reload()
    },
  }
}

import { create, mark } from '../features/editor/editor'
import { attachHover } from '../features/editor/hover'
import type { Environment, Output, Point } from '@leandesk/shared'
import { api, Conflict } from './api'
import { tabHistory } from './tabHistory'
import { startChecking, type CheckState } from './checking'
import { openDocument, type SaveState } from './document'
import type { Draft } from './drafts'

export type View = CheckState &
  SaveState & {
    mathlib: NonNullable<Output<'load'>['mathlib']>
    container: boolean
    storage: NonNullable<Output<'load'>['storage']>
    databaseWarning: string
  }
export const initial: View = {
  environment: 'core',
  mathlib: 'missing',
  container: false,
  storage: 'file',
  databaseWarning: '',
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
export function start(
  el: HTMLElement,
  first: Output<'load'>,
  update: (v: View) => void,
) {
  let view: View = {
    ...initial,
    engine: first.engine,
    mathlib: first.mathlib ?? 'missing',
    container: !!first.container,
    storage: first.storage ?? 'file',
  }
  let disposed = false,
    beat = false
  function emit(p: Partial<View>) {
    if (disposed) return
    view = { ...view, ...p }
    update(view)
  }

  const history =
    first.storage === 'postgres' ? tabHistory(first.workspace) : undefined
  const doc = openDocument(first, (body) => api('save', body), emit, history)
  const ed = create(el, doc.text, () => void doc.save('manual'))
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

  const lean = startChecking(
    first,
    {
      text: () => doc.text,
      point: pos,
      mark: (messages) => mark(ed, messages),
    },
    emit,
    () => view,
    doc.conflict,
  )
  attachHover(ed, lean.current)
  const disk = first.text
  if (
    /^-- Equality under composition\n/.test(disk) &&
    disk.split('\n')[6]?.trim() === 'rw [h₁]'
  )
    jump({ line: 6, character: disk.split('\n')[6].length })
  else ed.focus()

  ed.onDidChangeModelContent(() => {
    doc.edit(ed.getValue())
    lean.sync(175)
  })
  ed.onDidChangeCursorPosition(lean.cursor)
  function beforeUnload(e: BeforeUnloadEvent) {
    if (doc.busy) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  // One status request drives two independent checks. A newer Lean sync
  // invalidates the engine observation but not the storage observation.
  const ticker = window.setInterval(async () => {
    if (beat || view.conflict) return
    beat = true
    const previous = doc.base
    const { signal } = lean.current()
    try {
      const status = await api('status')
      if (disposed) return
      const databaseWarning = status.storageOffline
        ? 'PostgreSQL unavailable. Keep this tab open or download your work.'
        : ''
      if (databaseWarning !== view.databaseWarning) emit({ databaseWarning })
      if (!status.storageOffline) doc.observe(previous, status.digest)
      if (!signal.aborted && !view.conflict) lean.observe(status)
    } catch (e) {
      if (disposed) return
      if (e instanceof Conflict) doc.conflict(e)
      else if (!signal.aborted) lean.offline(e)
    } finally {
      beat = false
    }
  }, 2200)
  lean.sync()
  return {
    ed,
    history: history?.list ?? (() => api('history')),
    revision: (name: string, signal: AbortSignal) =>
      history?.revision(name) ?? api('revision', { name }, signal),
    jump,
    drafts: doc.drafts,
    forget: doc.forget,
    dispose() {
      disposed = true
      clearInterval(ticker)
      window.removeEventListener('beforeunload', beforeUnload)
      lean.dispose()
      doc.dispose()
      ed.dispose()
    },
    restore(text: string, draft?: Draft) {
      if (doc.locked) return false
      ed.pushUndoStop()
      ed.executeEdits('history', [
        { range: ed.getModel()!.getFullModelRange(), text },
      ])
      ed.pushUndoStop()
      void doc.restore(draft)
      return true
    },
    selectEnvironment(name: Environment) {
      if (lean.selectEnvironment(name)) ed.focus()
    },
    restart: lean.restart,
    reload() {
      emit({ dirty: false })
      location.reload()
    },
  }
}

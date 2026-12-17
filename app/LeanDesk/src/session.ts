import { create, mark, type Point, type Msg } from './editor'
export type Step = Point & { goals: string[] | null }
export type View = {
  point: Point
  step?: Step
  messages: Msg[]
  history: Step[]
  saved: string
  problem: string
  engine: string
  conflict: boolean
  dirty: boolean
}
export const initial: View = {
  point: { line: 0, character: 0 },
  messages: [],
  history: [],
  saved: 'Opening…',
  problem: '',
  engine: 'Lean 4',
  conflict: false,
  dirty: false,
}
type Reply = {
  text: string
  digest: string
  engine: string
  generation: number
  online: boolean
  goals: string[] | null
  messages: Msg[]
}
class Conflict extends Error {}
export async function api(name: string, body: object = {}): Promise<Reply> {
  const r = await fetch('/api/' + name, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Lean-Desk': '1' },
    signal: AbortSignal.timeout(name === 'goal' ? 50000 : 6000),
  })
  const v = await r.json()
  if (!r.ok) throw r.status === 409 ? new Conflict(v.error) : new Error(v.error)
  return v
}
function explain(err: unknown) {
  return err instanceof TypeError
    ? 'Local server unavailable. Restart the launcher.'
    : String((err as Error).message).slice(-500)
}
const key = 'desk.pending'
function stash(text?: string, base?: string) {
  try {
    if (text == null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify({ base, text }))
  } catch {}
}
export function start(
  el: HTMLElement,
  first: Reply,
  update: (v: View) => void,
) {
  let base = first.digest,
    disk = first.text,
    view = { ...initial, engine: first.engine },
    epoch = 0,
    saving = false,
    waiting = false,
    lastGen = -1
  let timer = 0,
    retry = 0,
    attempt = 0,
    beat = false
  function emit(p: Partial<View>) {
    view = { ...view, ...p }
    update(view)
  }
  let draft: undefined | { base: string; text: string }
  try {
    draft = JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {}
  if (draft?.text === disk) {
    draft = undefined
    stash()
  }
  const ed = create(el, draft?.text ?? disk, () => schedule(0))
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
  function invalidate() {
    epoch++
    waiting = false
    clearTimeout(timer)
    clearTimeout(retry)
    mark(ed, [])
    emit({ point: pos(), step: undefined, messages: [], problem: '' })
  }
  function conflict() {
    invalidate()
    emit({
      saved: 'Saving paused',
      conflict: true,
      problem:
        'The file changed on disk. Download this buffer before reloading the disk copy.',
    })
  }
  function schedule(delay = 130) {
    if (view.conflict) return
    invalidate()
    timer = window.setTimeout(check, delay)
  }
  function again(e: unknown) {
    emit({ problem: explain(e) })
    retry = window.setTimeout(
      check,
      Math.min(10000, 1000 * 2 ** Math.min(attempt++, 4)),
    )
  }
  async function check() {
    if (view.conflict || saving || waiting) return
    const value = ed.getValue()
    if (value !== disk) {
      saving = true
      emit({ saved: 'Saving…' })
      try {
        const r = await api('save', { base, text: value })
        base = r.digest
        disk = value
        if (ed.getValue() === disk) {
          stash()
          emit({ saved: 'Saved', dirty: false })
        } else stash(ed.getValue(), base)
      } catch (e) {
        if (e instanceof Conflict) conflict()
        else {
          emit({ saved: 'Unsaved' })
          again(e)
        }
        return
      } finally {
        saving = false
      }
      if (ed.getValue() !== disk) {
        schedule(25)
        return
      }
    } else if (view.dirty) {
      stash()
      emit({ saved: 'Saved', dirty: false })
    }
    if (view.conflict) return
    const token = epoch,
      point = pos()
    waiting = true
    emit({ problem: '', point })
    try {
      const r = await api('goal', { base, ...point })
      if (epoch !== token || r.digest !== base) return
      const step = { ...point, goals: r.goals }
      const history =
        r.goals === null
          ? view.history
          : [
              step,
              ...view.history.filter(
                (h) => h.line !== point.line || h.character !== point.character,
              ),
            ].slice(0, 10)
      attempt = 0
      lastGen = r.generation
      mark(ed, r.messages)
      emit({
        step,
        messages: r.messages,
        history,
        engine: r.engine,
        problem: '',
      })
    } catch (e) {
      if (token === epoch) {
        if (e instanceof Conflict) conflict()
        else again(e)
      }
    } finally {
      if (token === epoch) waiting = false
    }
  }
  function edited() {
    const text = ed.getValue()
    stash(text, base)
    emit({
      dirty: true,
      saved: view.conflict ? 'Saving paused' : 'Unsaved',
      history: [],
    })
    schedule(250)
  }
  const sample =
    /^-- Equality under composition\n/.test(disk) &&
    disk.split('\n')[6]?.trim() === 'rw [h₁]'
  if (sample && !draft) jump({ line: 6, character: disk.split('\n')[6].length })
  else ed.focus()
  ed.onDidChangeModelContent(edited)
  ed.onDidChangeCursorPosition(() => {
    if (!view.conflict) schedule(view.dirty ? 250 : 105)
  })
  window.addEventListener('beforeunload', (e) => {
    if (view.dirty || saving) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  window.setInterval(async () => {
    if (beat || view.conflict || view.dirty || saving || waiting || !view.step)
      return
    beat = true
    const token = epoch
    try {
      const s = await api('status')
      if (token !== epoch) return
      if (s.digest !== base) {
        conflict()
        return
      }
      if (!s.online || s.generation !== lastGen) {
        emit({ history: [] })
        schedule(0)
      } else if (s.engine !== view.engine) emit({ engine: s.engine })
    } catch (e) {
      if (epoch === token) {
        invalidate()
        again(e)
      }
    } finally {
      beat = false
    }
  }, 2200)
  if (draft) {
    emit({ dirty: true })
    if (draft.base !== base) conflict()
    else edited()
  } else {
    emit({ saved: 'Saved' })
    schedule(0)
  }
  return {
    ed,
    jump,
    restart: async () => {
      if (view.conflict) return
      invalidate()
      emit({ history: [] })
      try {
        await api('restart')
        schedule(0)
      } catch (e) {
        again(e)
      }
    },
    reload: () => {
      if (
        !confirm(
          'Discard the current buffer and reload Practice/Workspace.lean from disk?',
        )
      )
        return
      stash()
      emit({ dirty: false })
      location.reload()
    },
  }
}

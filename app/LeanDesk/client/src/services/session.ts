import { create, mark, modelFor, type Ed } from '../features/editor/editor'
import { attachHover } from '../features/editor/hover'
import { automaticLimit } from '@leandesk/shared'
import type {
  Action,
  Board,
  Environment,
  Input,
  Output,
  Point,
} from '@leandesk/shared'
import { api, Conflict, explain, RequestError, setWriter } from './api'
import {
  localSettings,
  openingSettings,
  saveLocal,
  preferenceQueue,
  type PreferenceView,
} from './preferences'
import type { SettingsData } from '@leandesk/shared'
import { tabHistory, pruneHistory } from './tabHistory'
import { startChecking, type CheckState } from './checking'
import { openDocument, type SaveState } from './document'
import { openDrafts, type Draft } from './drafts'

export type View = PreferenceView &
  CheckState &
  SaveState & {
    mathlib: NonNullable<Output<'load'>['mathlib']>
    container: boolean
    storage: NonNullable<Output<'load'>['storage']>
    board?: Board
    pending?: boolean
    tabError?: string
    unsaved?: string[]
    databaseWarning: string
  }
export const initial: View = {
  settings: openingSettings(),
  settingsPending: false,
  settingsError: '',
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
type WithoutAuth<T> = T extends unknown ? Omit<T, 'auth'> : never
type ArchiveRequest = WithoutAuth<Input<'archive'>>
type Slot = {
  doc: ReturnType<typeof openDocument>
  history?: ReturnType<typeof tabHistory>
  model: ReturnType<typeof modelFor>
  position?: ReturnType<Ed['saveViewState']>
  state: SaveState
}
export function start(
  el: HTMLElement,
  first: Output<'load'>,
  update: (v: View) => void,
  managed?: { board: Board; client: string; review: () => void },
) {
  let board = managed?.board
  const auth =
    managed && board?.writer
      ? { client: managed.client, generation: board.generation }
      : undefined
  if (managed) setWriter(auth)
  let active = board?.active ?? ''
  let view: View = {
    board,
    ...initial,
    settings: board?.preferences?.value ?? localSettings(),
    engine: first.engine,
    mathlib: first.mathlib ?? 'missing',
    container: !!first.container,
    storage: first.storage ?? 'file',
  }
  let replacing = false
  let disposed = false,
    beat = false
  function emit(p: Partial<View>) {
    if (disposed) return
    view = { ...view, ...p }
    update(view)
  }

  const preferences =
    auth && board?.preferences
      ? preferenceQueue(
          board.preferences,
          (payload) => api('preferences', { auth, ...payload }),
          emit,
        )
      : undefined
  function configure(settings: SettingsData) {
    if (disposed || replacing) return
    if (board?.writer) preferences?.update(settings)
    else {
      if (!board) saveLocal(settings)
      emit({ settings })
    }
  }
  const slots = new Map<string, Slot>()
  const writable = () => !board || board.writer
  function publish() {
    if (!board) return
    const unsaved = Array.from(slots)
      .filter(([, slot]) => slot.state.dirty || slot.state.conflict)
      .map(([id]) => id)
    emit({ board: { ...board, active }, unsaved })
  }
  function bind(id: string, data: { text: string; digest: string }) {
    const workspace = id ? first.workspace + '.' + id : first.workspace
    const history = id
      ? tabHistory(
          workspace + (board?.historyKey ? '.' + board.historyKey : ''),
        )
      : undefined
    const state: SaveState = {
      saved: '',
      dirty: false,
      storageError: '',
      recovery: 0,
      conflict: false,
    }
    const doc = openDocument(
      { ...first, ...data, workspace },
      (body) => {
        if (!writable()) throw new Conflict('This Playground is read-only.')
        return api('save', id ? { ...body, id, auth, edited: true } : body)
      },
      (patch) => {
        Object.assign(state, patch)
        if (active === id) emit(patch)
        if (slots.has(id)) publish()
      },
      history,
      !!id,
      !writable(),
    )
    return { doc, history, state }
  }
  function cleanHistory() {
    if (board?.writer) pruneHistory(first.workspace, board)
  }
  cleanHistory()
  const opened = bind(active, first)
  let doc = opened.doc
  const ed = create(el, doc.text, () => {
    if (writable()) void doc.save('manual')
  })
  const current = () => slots.get(active)!
  slots.set(active, { ...opened, model: ed.getModel()! })
  if (board) ed.updateOptions({ readOnly: !board.writer })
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
      id: () => active,
      suspended: () => !!board?.tabs.find((t) => t.id === active)?.suspended,
      point: pos,
      mark: (messages) => mark(ed, messages),
    },
    emit,
    () => view,
    (error) => {
      if (!board) doc.conflict(error)
      else void pulse()
    },
  )
  attachHover(ed, lean.current)
  ed.focus()

  let changing = false
  ed.onDidChangeModelContent(() => {
    if (changing || !writable()) return
    doc.edit(ed.getValue())
    lean.sync(175)
  })
  ed.onDidChangeCursorPosition(() => {
    if (changing) return
    if (writable()) lean.cursor()
    else emit({ point: pos() })
  })
  function beforeUnload(e: BeforeUnloadEvent) {
    if (
      (board?.writer && preferences?.dirty()) ||
      [...slots.values()].some((slot) => slot.doc.busy)
    ) {
      e.preventDefault()
      e.returnValue = true
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  function readOnly() {
    lean.dispose()
    mark(ed, [])
    ed.updateOptions({ readOnly: true })
    emit({
      step: undefined,
      checking: '',
      problem: '',
      messages: [],
      point: pos(),
    })
  }
  function release() {
    if (auth && board?.writer)
      void api('access', { mode: 'release', ...auth }).catch(() => {})
  }
  window.addEventListener('pagehide', release)
  function show(id: string) {
    if (id === active) return
    const previous = current()
    previous.position = ed.saveViewState()
    if (writable() && previous.doc.busy) void previous.doc.save('manual')
    active = id
    const slot = current()
    doc = slot.doc
    changing = true
    ed.setModel(slot.model)
    if (slot.position) ed.restoreViewState(slot.position)
    changing = false
    emit({ ...slot.state, step: undefined, messages: [], point: pos() })
    if (writable()) lean.sync()
    else mark(ed, [])
    publish()
    ed.focus()
    if (doc.drafts.length && writable()) managed?.review()
  }
  async function fetchSlot(id: string) {
    if (slots.has(id)) return
    const data = await api('read', { id })
    if (disposed) return
    slots.set(id, { ...bind(id, data), model: modelFor(data.text) })
  }
  let pending: Action['type'] | undefined
  let recovering = false
  let reconciling = false
  let reopenOnClose = false
  function reopen() {
    if (!board?.writer || disposed) return
    if (pending === 'close') {
      reopenOnClose = true
      return
    }
    const last = board.trash[0]
    if (!pending && last) void change({ type: 'restore', id: last.id })
  }
  async function change(action: Action) {
    if (!board || pending || disposed || replacing) return
    if (!board.tabs.some((t) => t.id === active)) return
    const selecting = action.type === 'select'
    if (!selecting && !board.writer) return
    pending = action.type
    let restoreId: string | undefined
    let sent = false,
      committed = false
    emit({ pending: true, tabError: '' })
    try {
      if (
        (action.type === 'new' || action.type === 'close') &&
        preferences?.dirty() &&
        !(await preferences.flush())
      )
        throw Error(
          'Settings are unsaved. Retry in Settings before creating or closing worksheets.',
        )
      if (action.type === 'select') {
        if (board.writer && action.id !== active && doc.busy)
          void doc.save('manual')
        await fetchSlot(action.id)
        if (disposed) return
        show(action.id)
        if (!board.writer) return
      }
      if (!auth || !board.writer) return
      if (action.type === 'close') {
        // A background tab can be closed without switching Monaco to it.
        // Never flush the foreground editor on behalf of a different document.
        const closing = slots.get(action.id)
        if (closing?.state.conflict)
          throw Error('Resolve the worksheet conflict before closing.')
        if (action.id === active) ed.updateOptions({ readOnly: true })
        await closing?.doc.save('manual')
        if (closing?.doc.locked)
          throw Error('Wait for Saved before closing this worksheet.')
        if (closing) action = { ...action, digest: closing.doc.base }
      }
      if (disposed || !board.writer) return
      sent = true
      const result = await api('change', {
        auth,
        revision: board.revision,
        action,
      })
      if (disposed || !board.writer) return
      committed = true
      await fetchSlot(result.active)
      if (disposed || !board.writer) return
      board = result
      cleanHistory()
      show(result.active)
      if (action.type === 'suspend' && action.id === active) lean.sync()
      if (
        action.type === 'suspend' ||
        action.type === 'limit' ||
        action.type === 'close'
      ) {
        const checkable = new Set(
          result.tabs.filter((t) => !t.suspended).map((t) => t.id),
        )
        emit({
          loaded: view.loaded
            ?.filter((id) => checkable.has(id))
            .slice(-(result.limit || automaticLimit)),
        })
      }
      if (action.type === 'close') {
        const closed = slots.get(action.id)
        closed?.doc.dispose()
        closed?.model.dispose()
        slots.delete(action.id)
        // Never substitute an older Trash entry if this close discarded
        // an untouched worksheet. Only undo a confirmed, recoverable close.
        const closedId = action.id
        if (reopenOnClose && result.trash.some((t) => t.id === closedId))
          restoreId = closedId
      }
      publish()
    } catch (e) {
      if (disposed || (auth && !board.writer)) return
      const rejected =
        e instanceof Conflict ||
        (e instanceof RequestError && [400, 413, 423].includes(e.status))
      if (sent && (committed || !rejected)) {
        recovering = true
        ed.updateOptions({ readOnly: true })
        await reconcile()
      } else emit({ tabError: explain(e) })
    } finally {
      if (!disposed && !recovering && action.type === 'close')
        ed.updateOptions({ readOnly: !writable() })
      reopenOnClose = false
      if (!recovering) {
        pending = undefined
        emit({ pending: false })
      }
    }
    if (restoreId) await change({ type: 'restore', id: restoreId })
  }
  function freeze(latest: Board) {
    if (!board || !board.writer || disposed) return
    recovering = false
    pending = undefined
    emit({ pending: false })
    board = { ...board, writer: false, generation: latest.generation }
    preferences?.dispose()
    emit({
      settingsPending: false,
      settingsError: preferences?.dirty()
        ? 'Editing rights changed. Unsaved settings apply to this tab only.'
        : '',
    })
    setWriter()
    for (const slot of slots.values()) slot.doc.dispose()
    readOnly()
    publish()
    emit({
      databaseWarning: '',
      tabError:
        'Editing rights changed. This copy is frozen. Download any unsaved text or review it in History after reloading.',
    })
  }

  // A lost response is not permission to repeat a structural mutation.
  // Keep every model until the server confirms membership and ownership.
  async function reconcile() {
    if (disposed || !board?.writer || !auth || reconciling) return
    reconciling = true
    emit({ pending: true, tabError: 'Verifying worksheet changes…' })
    try {
      const renew = () => api('access', { mode: 'renew', ...auth })
      const latest = await renew()
      if (disposed || !board.writer) return
      if (!latest.writer || latest.generation !== auth.generation)
        return freeze(latest)
      if (BigInt(latest.revision) < BigInt(board.revision))
        throw Error('Waiting for the latest worksheet list.')
      const unchanged = latest.revision === board.revision
      // If the request is still in flight, advance the revision with a
      // no-op selection. Only one transaction can win the revision check.
      const target = unchanged
        ? await api('change', {
            auth,
            revision: latest.revision,
            action: { type: 'select', id: latest.active },
          })
        : latest
      if (disposed || !board.writer) return
      await fetchSlot(target.active)
      if (disposed || !board.writer) return
      const verified = await renew()
      if (disposed || !board.writer) return
      if (!verified.writer || verified.generation !== auth.generation)
        return freeze(verified)
      if (
        verified.revision !== target.revision ||
        verified.active !== target.active
      )
        throw Error('Worksheet selection changed during recovery.')
      const open = new Set(verified.tabs.map((t) => t.id))
      for (const [id, slot] of slots)
        if (!open.has(id) && slot.doc.locked)
          throw Error('A closed worksheet has unsaved changes.')
      board = verified
      const moved = active !== board.active
      show(board.active)
      for (const [id, slot] of slots) {
        if (open.has(id)) continue
        slot.doc.dispose()
        slot.model.dispose()
        slots.delete(id)
      }
      cleanHistory()
      if (!moved) lean.sync()
      recovering = false
      pending = undefined
      reopenOnClose = false
      ed.updateOptions({ readOnly: false })
      publish()
      emit({
        pending: false,
        tabError: unchanged
          ? 'Worksheet change was not applied. Please try again.'
          : '',
      })
    } catch (e) {
      if (!disposed && board.writer)
        emit({
          tabError:
            explain(e) +
            ' Editing paused. Retrying automatically. Download unsaved work before reloading.',
        })
    } finally {
      reconciling = false
    }
  }

  async function pulse() {
    if (
      disposed ||
      replacing ||
      beat ||
      !writable() ||
      (!board && view.conflict)
    )
      return
    if (recovering) return reconcile()
    beat = true
    const observed = doc,
      previous = doc.base,
      id = active
    const { signal } = lean.current()
    try {
      if (board && auth) {
        const latest = await api('access', { mode: 'renew', ...auth })
        if (disposed) return
        if (!latest.writer || latest.generation !== auth.generation) {
          freeze(latest)
          return
        }
        if (!pending && board.revision === latest.revision) {
          const expired = board.trash.length !== latest.trash.length
          if (
            expired ||
            JSON.stringify(board.backups) !== JSON.stringify(latest.backups)
          ) {
            board = { ...board, backups: latest.backups, trash: latest.trash }
            if (expired) cleanHistory()
            publish()
          }
        }
        if (!pending && BigInt(latest.revision) > BigInt(board.revision)) {
          recovering = true
          pending = 'select'
          ed.updateOptions({ readOnly: true })
          await reconcile()
          return
        }
        const row = latest.tabs.find((t) => t.id === id)
        if (row) observed.observe(previous, row.digest)
      }
      const status = await api('status')
      if (disposed) return
      const databaseWarning = status.storageOffline
        ? 'PostgreSQL unavailable. Keep this tab open or download your work.'
        : ''
      if (databaseWarning !== view.databaseWarning) emit({ databaseWarning })
      if (!board && !status.storageOffline)
        observed.observe(previous, status.digest)
      if (!signal.aborted && !view.conflict) lean.observe(status)
    } catch (e) {
      if (disposed) return
      if (board)
        emit({
          databaseWarning:
            explain(e) + ' Keep this tab open or download your work.',
        })
      else if (e instanceof Conflict) observed.conflict(e)
      else if (!signal.aborted) lean.offline(e)
    } finally {
      beat = false
    }
  }
  async function archive(request: ArchiveRequest) {
    if (!board?.writer || !auth || disposed)
      throw Error('Only the editing client can manage archives.')
    if (
      pending ||
      preferences?.dirty() ||
      [...slots.values()].some((slot) => slot.doc.locked)
    )
      throw Error('Wait for all worksheets and settings to finish saving.')
    if (request.mode === 'replace' && request.revision !== board.revision)
      throw Error('Worksheet list changed. Preview the archive again.')
    if (request.mode !== 'replace') return api('archive', { ...request, auth })
    if (replacing) throw Error('Restoration is already in progress.')
    replacing = true
    emit({ pending: true })
    ed.updateOptions({ readOnly: true })
    try {
      const result = await api('archive', { ...request, auth })
      clearInterval(ticker)
      for (const slot of slots.values()) slot.doc.dispose()
      preferences?.dispose()
      readOnly()
      setWriter()
      board = { ...board, writer: false }
      publish()
      location.reload()
      return result
    } catch (e) {
      replacing = false
      emit({ pending: false })
      if (!disposed) ed.updateOptions({ readOnly: !writable() })
      throw e
    }
  }
  const ticker = window.setInterval(pulse, 2200)
  if (writable()) lean.sync()
  else readOnly()
  return {
    ed,
    managed: !!board,
    archive,
    configure,
    retrySettings: () => preferences?.flush(),
    change,
    reopen,
    // A different writer can close an untouched worksheet while this device
    // has unacknowledged text. Keep those drafts downloadable by identity.
    detachedDrafts() {
      if (!board?.writer) return []
      const prefix = first.workspace + '.'
      const open = new Set(board.tabs.map((t) => t.id))
      return openDrafts(first.workspace, undefined, () =>
        emit({ tabError: 'Some browser drafts could not be read.' }),
      ).drafts.flatMap((d) => {
        const id = d.key.slice(('desk.draft.' + prefix).length).split('.')[0]
        if (open.has(id)) return []
        const title =
          board?.trash.find((t) => t.id === id)?.title ?? 'Closed worksheet'
        return [{ ...d, title }]
      })
    },
    history: () => current().history?.list() ?? api('history'),
    revision: (name: string, signal: AbortSignal) =>
      current().history?.revision(name) ?? api('revision', { name }, signal),
    jump,
    get drafts() {
      return doc.drafts
    },
    forget: (draft: Draft) => {
      if (writable()) doc.forget(draft)
    },
    dispose() {
      disposed = true
      preferences?.dispose()
      clearInterval(ticker)
      window.removeEventListener('beforeunload', beforeUnload)
      lean.dispose()
      window.removeEventListener('pagehide', release)
      ed.dispose()
      for (const slot of slots.values()) {
        slot.doc.dispose()
        slot.model?.dispose()
      }
    },
    restore(text: string, draft?: Draft) {
      if (replacing || recovering || !writable() || doc.locked) return false
      ed.pushUndoStop()
      ed.executeEdits('history', [
        { range: ed.getModel()!.getFullModelRange(), text },
      ])
      ed.pushUndoStop()
      void doc.restore(draft)
      return true
    },
    selectEnvironment(name: Environment) {
      if (writable() && lean.selectEnvironment(name)) ed.focus()
    },
    restart: () => {
      if (writable()) return lean.restart()
    },
    reload() {
      emit({ dirty: false })
      location.reload()
    },
  }
}

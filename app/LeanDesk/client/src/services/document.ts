import type { Input, Output, SaveKind } from '@leandesk/shared'
import { Conflict, explain } from './api'
import type { tabHistory } from './tabHistory'
import { openDrafts, type Draft } from './drafts'

export type SaveState = {
  saved: string
  storageError: string
  conflict: boolean
  dirty: boolean
  recovery: number
}

// Own the latest text independently of Monaco and the Lean request lifecycle.
export function openDocument(
  first: Pick<Output<'load'>, 'workspace' | 'digest' | 'text' | 'storage'>,
  write: (body: Input<'save'>) => Promise<Output<'save'>>,
  update: (patch: Partial<SaveState>) => void,
  history?: ReturnType<typeof tabHistory>,
  managed = false,
  readOnly = false,
) {
  const temporary = first.storage === 'temporary'
  let text = first.text,
    disk = first.text,
    base = first.digest
  let disposed = false,
    saving = false,
    retry = 0,
    saveTimer = 0
  let view: SaveState = {
    saved: temporary ? 'Temporary' : 'Saved',
    dirty: false,
    conflict: false,
    recovery: 0,
    storageError: '',
  }
  function emit(patch: Partial<SaveState>) {
    if (disposed) return
    view = { ...view, ...patch }
    update(view)
  }
  let warning = ''
  const recovery = openDrafts(
    first.workspace,
    disk,
    () => {
      warning = 'Browser recovery unavailable. Keep a downloaded copy.'
      if (!view.conflict) emit({ storageError: warning })
    },
    readOnly,
  )
  const { drafts } = recovery
  function forget(draft: Draft) {
    recovery.forget(draft)
    emit({ recovery: drafts.length })
  }
  // A lost acknowledgement leaves the server state uncertain even when
  // the user has undone back to the last locally confirmed text.
  let uncertain = false
  let restoring: Draft | undefined
  const autosaveDelay = 1500
  let editedAt = 0
  let nextSave: SaveKind = 'auto'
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
    if (!temporary && !disposed && !view.conflict)
      saveTimer = window.setTimeout(save, delay)
  }
  // Serialize writes. An acknowledged save may already be behind the editor.
  async function save(kind: SaveKind = 'auto') {
    if (temporary || disposed || view.conflict) return
    if (kind !== 'auto') nextSave = kind
    if (saving) return
    const intent = nextSave
    nextSave = 'auto'
    clearTimeout(saveTimer)
    const snapshot = text
    saving = true
    try {
      if (snapshot !== disk || uncertain || (managed && view.dirty)) {
        emit({ saved: 'Saving…' })
        const r = await write({ text: snapshot, base, kind: intent })
        if (disposed || view.conflict) return
        uncertain = false
        if (snapshot !== disk) history?.record(disk, intent)
        disk = snapshot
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
      if (text === disk) {
        nextSave = 'auto'
        recovery.stash(base)
        emit({
          saved: 'Saved',
          dirty: false,
          storageError: warning || history?.warning || '',
        })
      } else {
        recovery.stash(base, text)
        planSave(
          nextSave === 'auto'
            ? Math.max(0, autosaveDelay - (performance.now() - editedAt))
            : 0,
        )
      }
    } catch (e) {
      if (disposed || view.conflict) return
      if (e instanceof Conflict) conflict(e)
      else {
        uncertain = first.storage === 'postgres'
        if (intent !== 'auto') nextSave = intent
        emit({ saved: 'Unsaved', storageError: explain(e) + ' Retrying save.' })
        planSave(Math.min(10000, 800 * 2 ** retry++))
      }
    } finally {
      saving = false
    }
  }

  emit({
    ...view,
    storageError: warning || history?.warning || '',
    recovery: drafts.length,
  })
  return {
    drafts,
    forget,
    conflict,
    save,
    get text() {
      return text
    },
    get base() {
      return base
    },
    get busy() {
      return view.dirty || saving
    },
    get locked() {
      return view.conflict || view.dirty || saving || disposed
    },
    observe(previous: string, digest: string) {
      if (previous === base && !saving && !view.dirty && digest !== base)
        conflict(
          new Conflict(
            first.storage === 'postgres'
              ? 'A different revision was saved in PostgreSQL.'
              : 'The worksheet changed on disk.',
          ),
        )
    },
    edit(value: string) {
      if (disposed) return
      text = value
      recovery.stash(base, text)
      emit({
        dirty: true,
        saved: temporary
          ? 'Temporary'
          : view.conflict
            ? 'Saving paused'
            : 'Unsaved',
      })
      editedAt = performance.now()
      planSave(autosaveDelay)
    },
    restore(draft?: Draft) {
      restoring = draft
      return save('restore')
    },
    dispose() {
      disposed = true
      clearTimeout(saveTimer)
    },
  }
}

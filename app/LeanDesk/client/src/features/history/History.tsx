import { useEffect, useRef, useState } from 'react'
import { Confirm } from '../../components/Confirm'
import { checkpoints } from './checkpoints'
import type { start } from '../../services/session'
import type { Draft } from '../../services/drafts'
import styles from './History.module.css'
import { I } from '../../components/art'

type Item = { name: string; time: number; bytes?: number; draft?: Draft }
type Props = {
  session: ReturnType<typeof start>
  close: () => void
  download: (text: string) => void
  readOnly?: boolean
  locked: boolean
}
export function History({ session, close, download, locked, readOnly }: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<Item[]>(
    session.drafts.map((d) => ({ name: d.key, time: d.time, draft: d })),
  )
  const [selected, select] = useState('')
  const [all, setAll] = useState(false)
  const [confirming, confirmAction] = useState<'restore' | 'discard'>()
  const grouped = checkpoints(items)
  const rows = all ? items : grouped
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<{ name: string; text: string }>()
  const item = rows.find((row) => row.name === selected) ?? rows[0]
  useEffect(() => {
    modal.current?.showModal()
    session
      .history()
      .then((rows) => setItems((prev) => [...prev, ...rows]))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (!item) return
    if (item.draft) {
      setPreview({ name: item.name, text: item.draft.text })
      return
    }
    const ctrl = new AbortController()
    setPreview(undefined)
    session
      .revision(item.name, ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) setPreview({ name: item.name, text: r.text })
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message)
      })
    return () => ctrl.abort()
  }, [item])
  const text = preview?.name === item?.name ? preview?.text : undefined
  return (
    <dialog
      className={styles.history}
      ref={modal}
      onClose={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="row spread">
        <h2>Worksheet history</h2>
        <button
          className="ui icon"
          aria-label="Close history"
          onClick={() => modal.current?.close()}
        >
          <I n="x" />
        </button>
      </div>
      {session.managed && (
        <p>
          Saved versions for this browser tab survive a refresh. Closing the tab
          ends this history. Emergency drafts are kept separately.
        </p>
      )}
      {error && (
        <p role="alert" className="alarm">
          {error}
        </p>
      )}
      {!item ? (
        <p>
          {loading
            ? 'Loading history…'
            : 'Earlier copies will appear here after your first edit.'}
        </p>
      ) : (
        <>
          <p>
            {item.draft
              ? 'An earlier browser session left this draft. Compare it with your saved worksheet before restoring.'
              : all
                ? 'All retained copies are listed, newest first.'
                : 'Nearby saves are grouped into five-minute intervals. The earliest retained copy is always included.'}
          </p>
          {items.length > grouped.length && (
            <div className="seg small" role="group" aria-label="History detail">
              <button
                className="ui"
                aria-pressed={!all}
                onClick={() => {
                  if (item && !grouped.includes(item)) {
                    const group = grouped
                      .filter((row) => !row.draft && row.time >= item.time)
                      .at(-1)
                    select(group?.name ?? '')
                  }
                  setAll(false)
                  setError('')
                }}
              >
                Checkpoints
              </button>
              <button
                className="ui"
                aria-pressed={all}
                onClick={() => {
                  setAll(true)
                  setError('')
                }}
              >
                All saves
              </button>
            </div>
          )}
          <select
            aria-label="Revision"
            value={item.name}
            onChange={(e) => {
              select(e.target.value)
              setError('')
            }}
          >
            {rows.map((row) => (
              <option key={row.name} value={row.name}>
                {row.draft ? 'Browser draft' : 'Saved copy'} ·{' '}
                {new Date(row.time).toLocaleString()} ·{' '}
                {row.bytes !== undefined
                  ? row.bytes + ' bytes'
                  : row.draft?.text.length + ' characters'}
              </option>
            ))}
          </select>
          <textarea aria-label="Revision preview" value={text ?? ''} readOnly />
          {locked && (
            <p>
              {readOnly
                ? 'Take over editing before restoring.'
                : 'Resolve pending saves or conflicts before restoring.'}
            </p>
          )}
          <div className="row spread">
            <button
              className="ui tool"
              disabled={text === undefined}
              onClick={() => download(text!)}
            >
              Download copy
            </button>
            {item.draft && !readOnly && (
              <button
                className="ui tool destructive"
                onClick={() => confirmAction('discard')}
              >
                Discard draft
              </button>
            )}
            <button
              className="ui tool primary"
              disabled={locked || text === undefined}
              onClick={() => confirmAction('restore')}
            >
              Restore copy
            </button>
          </div>
          {confirming === 'restore' && (
            <Confirm
              title="Restore this copy?"
              action="Restore worksheet"
              disabled={locked || text === undefined}
              cancel={() => confirmAction(undefined)}
              accept={() => {
                if (text !== undefined && session.restore(text, item.draft)) {
                  modal.current?.close()
                } else
                  setError('Wait for pending saves to finish before restoring.')
                confirmAction(undefined)
              }}
            >
              This will replace your worksheet with the copy from{' '}
              {new Date(item.time).toLocaleString()}. Your current version will
              remain in History.
            </Confirm>
          )}
          {confirming === 'discard' && item.draft && (
            <Confirm
              destructive
              title="Discard this draft?"
              action="Discard permanently"
              cancel={() => confirmAction(undefined)}
              accept={() => {
                try {
                  session.forget(item.draft!)
                  setItems((prev) => prev.filter((x) => x !== item))
                  select('')
                } catch {
                  setError('Could not remove draft.')
                }
                confirmAction(undefined)
              }}
            >
              This removes the browser draft. Your saved worksheet will stay as
              it is.
            </Confirm>
          )}
        </>
      )}
    </dialog>
  )
}

import { useEffect, useRef, useState } from 'react'
import { api } from '../../services/api'
import type { Draft, start } from '../../services/session'
import styles from './History.module.css'
import { I } from '../../components/art'

type Item = { name: string; time: number; bytes?: number; draft?: Draft }
type Props = {
  session: ReturnType<typeof start>
  close: () => void
  download: (text: string) => void
  locked: boolean
}
export function History({ session, close, download, locked }: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<Item[]>(
    session.drafts.map((d) => ({ name: d.key, time: d.time, draft: d })),
  )
  const [selected, select] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<{ name: string; text: string }>()
  const item = items[selected]
  useEffect(() => {
    modal.current?.showModal()
    api('history')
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
    api('revision', { name: item.name }, ctrl.signal)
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
    <dialog className={styles.history} ref={modal} onClose={close}>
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
              : 'Preview a previous save. Restoring keeps a copy of the current worksheet in history.'}
          </p>
          <select
            aria-label="Revision"
            value={selected}
            onChange={(e) => {
              select(Number(e.target.value))
              setError('')
            }}
          >
            {items.map((row, i) => (
              <option key={row.name} value={i}>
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
            <p>Resolve pending saves or conflicts before restoring.</p>
          )}
          <div className="row spread">
            <button
              className="ui tool"
              disabled={text === undefined}
              onClick={() => download(text!)}
            >
              Download copy
            </button>
            {item.draft && (
              <button
                className="ui tool alarm"
                onClick={() => {
                  if (
                    !confirm(
                      'Remove this browser draft? The worksheet on disk will be unchanged.',
                    )
                  )
                    return
                  try {
                    session.forget(item.draft!)
                    setItems(items.filter((x) => x !== item))
                    select(0)
                  } catch {
                    setError('Could not remove draft.')
                  }
                }}
              >
                Discard draft
              </button>
            )}
            <button
              className={'ui tool ' + styles.restore}
              disabled={locked || text === undefined}
              onClick={() => {
                if (
                  !confirm(
                    'Replace the worksheet with this copy? The current version will be kept in history.',
                  )
                )
                  return
                if (session.restore(text!, item.draft)) modal.current?.close()
              }}
            >
              Restore copy
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

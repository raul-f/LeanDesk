import { useEffect, useRef, useState } from 'react'
import type { Draft } from '../../services/drafts'
import { automaticLimit, maxLimit, type Action } from '@leandesk/shared'
import { Confirm } from '../../components/Confirm'
import { I } from '../../components/art'
import type { useWorksheet } from './useWorksheet'
import styles from './Tabs.module.css'

export function Tabs({
  worksheet,
  download,
}: {
  worksheet: ReturnType<typeof useWorksheet>
  download: (text: string, title: string) => void
}) {
  const { session, v, take } = worksheet
  const { tabs, active: id, writer, trash } = v.board!
  const index = tabs.findIndex((t) => t.id === id)
  const tab = tabs[index]
  const { limit } = v.board!
  const { panel, setPanel: set } = worksheet
  const [drafts, found] = useState<(Draft & { title: string })[]>([])
  const [title, rename] = useState('')
  const modal = useRef<HTMLDialogElement>(null)
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    selected.current?.parentElement?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [id, index])
  useEffect(() => {
    if (panel === 'trash') found(session.current?.detachedDrafts() ?? [])
    if (panel && panel !== 'take') modal.current?.showModal()
  }, [panel])
  function send(a: Action) {
    set(undefined)
    void session.current?.change(a)
  }
  const duplicate = () =>
    send({ type: 'duplicate', id, text: session.current!.ed.getValue() })
  const pin = () => send({ type: 'pin', id, pinned: !tab.pinned })
  const close = () => send({ type: 'close', id, digest: tab.digest })
  const reopen = () => {
    set(undefined)
    session.current?.reopen()
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('.playPage[inert]') ||
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.isComposing ||
        e.repeat ||
        document.querySelector('dialog[open]')
      )
        return
      const letter = e.key.toLowerCase()
      // Reopen can arrive while the close request is still in flight.
      if (writer && (letter === 'u' || letter === 'r')) {
        e.preventDefault()
        e.stopPropagation()
        reopen()
        return
      }
      if (v.pending) return
      const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (dir) {
        send({
          type: 'select',
          id: tabs[(index + dir + tabs.length) % tabs.length].id,
        })
      } else if (writer) {
        switch (letter) {
          case 'n':
            send({ type: 'new' })
            break
          case 'j':
            duplicate()
            break
          case 'p':
            pin()
            break
          case 'w':
            if (!tab.pinned) close()
            break
          default:
            return
        }
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  return (
    <>
      <div className={styles.strip}>
        <div className={styles.list} role="group" aria-label="Worksheets">
          {tabs.map((t) => {
            const current = t.id === id
            return (
              <div key={t.id} className={styles.tab} data-current={current}>
                <button
                  ref={current ? selected : undefined}
                  className="ui"
                  disabled={v.pending}
                  aria-pressed={current}
                  aria-label={t.title}
                  title={
                    t.title +
                    (t.pinned ? ' · Pinned' : '') +
                    (t.suspended
                      ? ' · Checking suspended'
                      : v.loaded?.includes(t.id)
                        ? ' · Loaded in Lean'
                        : '')
                  }
                  onClick={() => {
                    if (!current) send({ type: 'select', id: t.id })
                    else session.current?.ed.focus()
                  }}
                >
                  {t.pinned && <I n="pin" />}
                  {t.suspended && (
                    <span aria-label="Checking suspended">Ⅱ</span>
                  )}
                  <span className={styles.title}>{t.title}</span>
                  {v.unsaved?.includes(t.id) && (
                    <b className="alarm" aria-label="Unsaved">
                      •
                    </b>
                  )}
                </button>
                {writer && !t.pinned && (
                  <button
                    key={current ? 'active' : 'background'}
                    className={'ui ' + styles.close}
                    aria-label={
                      current ? 'Close worksheet' : 'Close ' + t.title
                    }
                    title={'Close ' + t.title + (current ? ' · Alt W' : '')}
                    disabled={v.pending}
                    onClick={() =>
                      send({ type: 'close', id: t.id, digest: t.digest })
                    }
                  >
                    <I n="x" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {writer && (
          <button
            className={'ui ' + styles.add}
            aria-label="New worksheet"
            title="New worksheet · Alt N"
            disabled={v.pending}
            onClick={() => send({ type: 'new' })}
          >
            <I n="plus" />
          </button>
        )}
      </div>
      {panel === 'take' ? (
        <Confirm
          title="Take over editing?"
          action="Take over editing"
          cancel={() => set(undefined)}
          accept={() => {
            set(undefined)
            void take()
          }}
        >
          Open the latest saved worksheets here. The other client will become
          read-only. Its unsaved edits stay on that device. Download any unsaved
          text in this window first.
        </Confirm>
      ) : (
        panel && (
          <dialog
            ref={modal}
            className={styles.modal}
            onCancel={() => set(undefined)}
          >
            <div className="row spread">
              <h2>
                {panel === 'rename'
                  ? 'Rename worksheet'
                  : panel === 'trash'
                    ? 'Trash'
                    : 'Worksheet actions'}
              </h2>
              <button
                className="ui icon"
                aria-label="Dismiss"
                onClick={() => set(undefined)}
              >
                <I n="x" />
              </button>
            </div>
            {panel === 'actions' ? (
              <div className={styles.actions}>
                <button className="ui tool" onClick={duplicate}>
                  Duplicate <kbd>Alt J</kbd>
                </button>
                <button
                  className="ui tool"
                  onClick={() => {
                    rename(tab.title)
                    set('rename')
                  }}
                >
                  Rename
                </button>
                <button className="ui tool" onClick={pin}>
                  {tab.pinned ? 'Unpin' : 'Pin'} <kbd>Alt P</kbd>
                </button>
                <button
                  className="ui tool"
                  disabled={index === 0}
                  onClick={() =>
                    send({ type: 'move', id, position: index - 1 })
                  }
                >
                  Move left
                </button>
                <button
                  className="ui tool"
                  disabled={index === tabs.length - 1}
                  onClick={() =>
                    send({ type: 'move', id, position: index + 1 })
                  }
                >
                  Move right
                </button>
                <button
                  className="ui tool"
                  onClick={() =>
                    send({ type: 'suspend', id, suspended: !tab.suspended })
                  }
                >
                  {tab.suspended ? 'Resume checking' : 'Suspend checking'}
                </button>
                <details className={styles.advanced}>
                  <summary>Lean memory</summary>
                  <label>
                    Loaded worksheet limit
                    <select
                      value={limit}
                      onChange={(e) =>
                        send({ type: 'limit', limit: Number(e.target.value) })
                      }
                    >
                      <option value={0}>Automatic ({automaticLimit})</option>
                      {Array.from({ length: maxLimit }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {v.loaded?.length ?? 0} loaded. Lean keeps recently used
                    worksheets ready. Lower the limit to save memory. Your text
                    and undo history stay in the editor.
                  </p>
                </details>
                <button
                  className="ui tool"
                  disabled={!trash.length}
                  aria-keyshortcuts="Alt+U Alt+R"
                  onClick={reopen}
                >
                  Reopen closed <kbd>Alt U</kbd>
                </button>
                <button
                  className="ui tool"
                  onClick={() => {
                    set('trash')
                  }}
                >
                  Trash <span>{trash.length}</span>
                </button>
                <button
                  className="ui tool"
                  disabled={tab.pinned}
                  onClick={close}
                >
                  Close worksheet <kbd>Alt W</kbd>
                </button>
              </div>
            ) : panel === 'rename' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (title.trim())
                    send({ type: 'rename', id, title: title.trim() })
                }}
              >
                <input
                  autoFocus
                  maxLength={120}
                  aria-label="Worksheet title"
                  value={title}
                  onChange={(e) => rename(e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
                <button className="ui tool primary" disabled={!title.trim()}>
                  Rename
                </button>
              </form>
            ) : (
              <div className={styles.actions}>
                <p>
                  New closures stay here for {v.settings.storage.days}{' '}
                  {v.settings.storage.days === 1 ? 'day' : 'days'}. Earlier
                  expiry dates stay unchanged. Select a worksheet to reopen it.
                </p>
                {!trash.length && <p>Trash is empty.</p>}
                {trash.map((t) => (
                  <button
                    className="ui tool"
                    key={t.id}
                    onClick={() => send({ type: 'restore', id: t.id })}
                  >
                    <span>{t.title}</span>
                    <small>
                      Expires {new Date(t.expires).toLocaleDateString()}
                    </small>
                  </button>
                ))}
                {!!drafts.length && (
                  <>
                    <p>
                      Unsaved drafts on this device. Download a copy to review
                      it separately.
                    </p>
                    {drafts.map((d) => (
                      <button
                        className="ui tool"
                        key={d.key}
                        onClick={() => download(d.text, d.title)}
                      >
                        <span>Download {d.title}</span>
                        <small>{new Date(d.time).toLocaleString()}</small>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </dialog>
        )
      )}
    </>
  )
}

export function WorksheetNotices({
  worksheet,
}: {
  worksheet: ReturnType<typeof useWorksheet>
}) {
  const { v } = worksheet
  const writer = v.board?.writer
  return (
    <>
      {' '}
      {!writer && (
        <div className={styles.reader} role="status">
          <span>
            <b>Read-only</b> · Refresh for the latest saved worksheets. Live
            checking belongs to the editor.
          </span>
          <button
            className="ui tool primary"
            disabled={v.pending}
            onClick={() => worksheet.setPanel('take')}
          >
            Take over
          </button>
        </div>
      )}
      {v.tabError && (
        <div className="banner" role="alert">
          {v.tabError}
        </div>
      )}
    </>
  )
}

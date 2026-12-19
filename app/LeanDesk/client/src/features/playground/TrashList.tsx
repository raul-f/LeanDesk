import { useState } from 'react'
import type { Action } from '@leandesk/shared'
import { Confirm } from '../../components/Confirm'
import { I } from '../../components/art'
import type { useWorksheet } from './useWorksheet'
import styles from './Tabs.module.css'

export function TrashList({
  worksheet,
  send,
}: {
  worksheet: ReturnType<typeof useWorksheet>
  send: (action: Action) => void
}) {
  const { v, session } = worksheet
  const { writer, trash, revision } = v.board!
  const days = v.settings.storage.days
  const [deletion, confirm] = useState<{
    revision: string
    target?: (typeof trash)[number]
  }>()
  const target = deletion?.target
  const count =
    trash.length + (trash.length === 1 ? ' worksheet' : ' worksheets')
  const disabled = !writer || v.pending

  return (
    <>
      <p className={styles.hint}>
        {trash.length ? 'Select a worksheet to reopen it. ' : ''}
        Newly closed worksheets stay here for {days}{' '}
        {days === 1 ? 'day' : 'days'}.
      </p>
      {!trash.length && <p role="status">Trash is empty.</p>}
      {!!trash.length && (
        <>
          <ul className={styles.trashList} aria-label="Closed worksheets">
            {trash.map((t) => (
              <li key={t.id}>
                <button
                  className={'ui ' + styles.reopen}
                  title={'Reopen ' + t.title}
                  disabled={disabled}
                  onClick={() => send({ type: 'restore', id: t.id })}
                >
                  <I n="restart" />
                  <span>
                    <span>{t.title}</span>
                    <small>
                      Expires {new Date(t.expires).toLocaleDateString()}
                    </small>
                  </span>
                </button>
                {writer && (
                  <button
                    className={'ui ' + styles.remove}
                    title="Delete permanently…"
                    aria-label={'Delete ' + t.title + ' permanently'}
                    disabled={disabled}
                    onClick={() => confirm({ revision, target: t })}
                  >
                    <I n="trash" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className={styles.trashFooter}>
            <span role="status">{count}</span>
            {writer && (
              <button
                className={'ui ' + styles.emptyTrash}
                disabled={disabled}
                onClick={() => confirm({ revision })}
              >
                <I n="trash" /> Empty Trash…
              </button>
            )}
          </div>
        </>
      )}
      {v.tabError && <p role="alert">{v.tabError}</p>}
      {deletion && (
        <Confirm
          destructive
          title={target ? 'Delete worksheet?' : 'Empty Trash?'}
          action={target ? 'Delete permanently' : 'Empty Trash'}
          disabled={
            disabled ||
            !trash.length ||
            deletion.revision !== revision ||
            (target && !trash.some((t) => t.id === target.id))
          }
          cancel={() => confirm(undefined)}
          accept={() => {
            confirm(undefined)
            if (target)
              void session.current?.change({
                type: 'deleteTrashed',
                id: target.id,
              })
            else send({ type: 'emptyTrash' })
          }}
        >
          {deletion.revision !== revision ? (
            'The Playground changed. Cancel and review Trash again.'
          ) : (
            <>
              Permanently delete{' '}
              {target ? <strong>“{target.title}”</strong> : count} from this
              Playground? This cannot be undone. Browser drafts and existing
              backups will remain.
            </>
          )}
        </Confirm>
      )}
    </>
  )
}

import { useState, useRef } from 'react'
import { maxArchive, type Output } from '@leandesk/shared'
import { Confirm } from '../../components/Confirm'
import { explain } from '../../services/api'
import type { start, View } from '../../services/session'

type Preview = {
  summary: NonNullable<Output<'archive'>['summary']>
  content: string
  revision: string
  name: string
}
function read(file: File): Promise<string> {
  if (file.size > maxArchive) throw Error('Choose a ZIP smaller than 36 MiB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Cannot read this ZIP.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}
function download(content: string, name: string) {
  const raw = atob(content)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  const url = URL.createObjectURL(
    new Blob([bytes], { type: 'application/zip' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function Archives({
  session,
  view,
}: {
  session: ReturnType<typeof start>
  view: View
}) {
  const { writer, revision, backups } = view.board!
  const picker = useRef<HTMLInputElement>(null)
  const [preview, show] = useState<Preview>()
  const [busy, setBusy] = useState('')
  const [error, fail] = useState('')
  const [notice, report] = useState('')
  const blocked =
    !writer ||
    !!busy ||
    !!view.pending ||
    !!view.unsaved?.length ||
    view.settingsPending ||
    !!view.settingsError
  async function run(message: string, task: () => Promise<void>) {
    if (blocked) return
    setBusy(message)
    fail('')
    report('')
    try {
      await task()
    } catch (e) {
      fail(explain(e))
    } finally {
      setBusy('')
    }
  }
  function backup() {
    void run('Verifying backup…', async () => {
      const result = await session.archive({ mode: 'backup' })
      report('Verified copy saved as ' + result.filename)
    })
  }
  function save() {
    void run('Preparing export…', async () => {
      const result = await session.archive({ mode: 'export' })
      if (!result.content || !result.filename) throw Error('Missing archive.')
      download(result.content, result.filename)
      report('ZIP prepared. Check your browser downloads.')
    })
  }
  function choose(file: File) {
    void run('Checking archive…', async () => {
      const content = await read(file)
      const { summary } = await session.archive({ mode: 'preview', content })
      if (!summary) throw Error('Missing preview.')
      show({ summary, content, revision, name: file.name })
    })
  }
  function replace() {
    if (!preview) return
    const {
      content,
      revision,
      summary: { fingerprint },
    } = preview
    void run('Saving a recovery copy and restoring…', async () => {
      try {
        await session.archive({
          mode: 'replace',
          revision,
          content,
          fingerprint,
        })
      } finally {
        show(undefined)
      }
    })
  }
  const data = preview?.summary
  return (
    <>
      <div className="archiveTools">
        <button
          className="ui tool archiveButton"
          disabled={blocked}
          onClick={backup}
        >
          Back up now
        </button>
        <p className="prefNote">
          {backups?.latest
            ? 'Last automatic copy · ' + backups.latest + ' UTC'
            : 'No automatic copy yet.'}
        </p>
      </div>
      <p className="prefNote archivePath">Backup folder · {backups?.folder}</p>
      {backups?.warning && (
        <p className="alarm" role="alert">
          {backups.warning}
        </p>
      )}
      <h3>Playground archive</h3>
      <p className="prefNote">
        Transfer all saved worksheets, Trash and shared settings. Browser drafts
        and session history stay on this device. Use a separate drive for
        protection against disk failure.
      </p>
      <div className="archiveTools">
        <button className="ui tool primary" disabled={blocked} onClick={save}>
          Export ZIP
        </button>
        <button
          className="ui tool archiveButton"
          disabled={blocked}
          onClick={() => picker.current?.click()}
        >
          Restore from ZIP…
        </button>
        <input
          ref={picker}
          hidden
          type="file"
          accept=".zip,application/zip"
          aria-label="Playground ZIP"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) choose(file)
          }}
        />
      </div>
      {error ? (
        <p className="alarm archivePath" role="alert">
          {error}
        </p>
      ) : (
        <p className="prefNote archivePath" role="status">
          {busy ||
            notice ||
            (!writer
              ? 'Only the editing client can manage archives.'
              : blocked
                ? 'Wait for all changes to be saved.'
                : 'Choose a trusted LeanDesk ZIP to preview it before replacing anything.')}
        </p>
      )}
      {preview && data && (
        <Confirm
          title="Replace the Playground?"
          action={busy ? 'Restoring…' : 'Replace Playground'}
          disabled={blocked || preview.revision !== revision}
          cancel={() => {
            if (!busy) show(undefined)
          }}
          accept={replace}
        >
          <strong className="archivePath">{preview.name}</strong>
          <br />
          Compatible · LeanDesk {data.release} ·{' '}
          {new Date(data.created).toLocaleString()}
          <br />
          {data.open} open · {data.trash} in Trash · {data.expired} expired and
          skipped
          <br />
          <br />A recovery ZIP will be saved first. This replaces all
          worksheets, Trash and shared settings, ends session history and
          reloads LeanDesk. Restore only trusted files. Lean can run code while
          checking them.
        </Confirm>
      )}
    </>
  )
}

import { useEffect, useState } from 'react'
import { Confirm } from '../../components/Confirm'
import { EnvironmentPicker } from '../../components/EnvironmentPicker'
import { I, Wave } from '../../components/art'
import { History } from '../history/History'
import { Goal, Disclosure } from '../infoview/Goal'
import { Timeline, useTrace } from '../trace/Timeline'
import { warning } from '../../services/session'
import { PaneDivider } from './PaneDivider'
import { Tabs, WorksheetNotices } from './Tabs'
import type { useWorksheet } from './useWorksheet'

function download(text: string, title = 'Workspace') {
  const a = document.createElement('a')
  const uri = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
  )
  a.download =
    title.replace(/[\\/:*?"<>|]/g, '_').replace(/\.lean$/i, '') + '.lean'
  a.href = uri
  a.click()
  setTimeout(() => URL.revokeObjectURL(uri), 5000)
}

export function Playground({
  worksheet,
  covered,
  manualCopy,
  focus,
  ornament,
}: {
  worksheet: ReturnType<typeof useWorksheet>
  covered: boolean
  manualCopy: (text: string) => void
  focus: boolean
  ornament: boolean
}) {
  const { box, session, v, history, setHistory, fatal } = worksheet
  const tab = v.board?.tabs.find((t) => t.id === v.board?.active)
  const suspended = !!tab?.suspended
  const reader = v.board && !v.board.writer
  const name = tab?.title ?? 'Workspace.lean'
  const temporary = v.storage === 'temporary'
  const postgres = v.storage === 'postgres'
  const reloadAction = postgres ? 'Reload saved copy' : 'Reload disk copy'
  const [reload, setReload] = useState(false)
  const [notice, say] = useState('')
  const { infoview: layout, format } = v.settings.appearance
  const present = (patch: Partial<typeof v.settings.appearance>) =>
    session.current?.configure({
      ...v.settings,
      appearance: { ...v.settings.appearance, ...patch },
    })

  const plain = format === 'Plain'
  async function copy() {
    if (!session.current || !v.step || pending) return
    const text = [
      v.engine +
        ' · ' +
        (tab ? name : 'Practice/Workspace.lean') +
        ' · line ' +
        (v.point.line + 1) +
        ', column ' +
        (v.point.character + 1),
      session.current.ed.getValue(),
      'Goals at the cursor',
      v.step.goals === null
        ? 'Outside tactic proof'
        : v.step.goals.join('\n\n') || 'No goals.',
      v.checking
        ? 'Messages\n' + v.checking
        : v.messages.length
          ? 'Messages'
          : 'Messages\nNo errors, warnings or informational messages.',
      ...v.messages.map(
        (m) =>
          (['', 'Error', 'Warning', 'Info', 'Hint'][m.severity] || 'Message') +
          ' · Line ' +
          (m.range.start.line + 1) +
          ' · ' +
          m.message,
      ),
    ].join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      say('Copied code, goals and messages')
      setTimeout(() => say(''), 2200)
    } catch {
      manualCopy(text)
    }
  }
  const position = (p: typeof v.point) =>
    'Ln ' + (p.line + 1) + ', Col ' + (p.character + 1)
  const ready = !suspended && !!v.step && !v.problem
  const [warming, setWarming] = useState(false)
  useEffect(() => {
    if (
      ready ||
      suspended ||
      reader ||
      fatal ||
      v.problem ||
      v.environment === 'core'
    ) {
      setWarming(false)
      return
    }
    const timer = window.setTimeout(() => setWarming(true), 700)
    return () => window.clearTimeout(timer)
  }, [ready, suspended, reader, fatal, v.problem, v.environment])
  const moving =
    !!v.step &&
    (v.step.line !== v.point.line || v.step.character !== v.point.character)
  const trace = useTrace(
    layout === 'Trace' && ready ? v.step : undefined,
    moving,
  )
  const shown = trace.shown ?? v.step
  const pending = moving || shown !== v.step
  const errors = v.messages.filter((d) => d.severity === 1).length
  const warnings = v.messages.filter((d) => d.severity === 2).length
  const actions = (
    <div className="row actions">
      <button
        className="ui tool"
        title="Session history"
        aria-label={v.recovery ? 'History (' + v.recovery + ')' : 'History'}
        disabled={!session.current}
        onClick={() => setHistory(true)}
      >
        <I n="time" />
        <span>History</span>
        {!!v.recovery && <b>{v.recovery}</b>}
      </button>
      <button
        className="ui tool"
        title="Download .lean"
        aria-label="Download"
        disabled={!session.current}
        onClick={() => download(session.current!.ed.getValue(), tab?.title)}
      >
        <I n="save" />
        <span>Download</span>
      </button>
      {v.board?.writer && (
        <button
          className="ui icon"
          aria-label="Worksheet actions"
          title="Worksheet actions"
          disabled={v.pending}
          onClick={() => worksheet.setPanel('actions')}
        >
          <I n="more" />
        </button>
      )}
    </div>
  )
  const help = temporary
    ? 'Temporary worksheet'
    : postgres
      ? 'PostgreSQL · Playground'
      : 'Local worksheet'
  return (
    <>
      <main
        className={'work' + (focus ? ' focused' : '')}
        aria-label="Playground"
      >
        {focus ? (
          ornament && (
            <div className="backdrop">
              <Wave large />
            </div>
          )
        ) : (
          <div className="workspace row spread">
            <h1>Playground</h1>
            {ornament && <Wave />}
            {actions}
          </div>
        )}
        {v.settingsError && (
          <div className="banner" role="alert">
            Settings · {v.settingsError}{' '}
            {v.board?.writer && (
              <button
                className="ui tool"
                onClick={() => session.current?.retrySettings()}
              >
                Retry settings
              </button>
            )}
          </div>
        )}
        {v.board && <WorksheetNotices worksheet={worksheet} />}
        {temporary && (
          <div className="banner" role="status">
            Temporary worksheet. Download your work before closing or reloading.
          </div>
        )}
        {v.board?.backups?.warning && (
          <div className="banner" role="alert">
            {v.board.backups.warning}
          </div>
        )}
        {v.databaseWarning && !v.storageError && (
          <div className="banner" role="alert">
            {v.databaseWarning}
          </div>
        )}
        {(v.problem || fatal || v.storageError) && (
          <div className="banner" role="alert">
            {fatal || warning(v.storageError, v.problem)}{' '}
            {fatal ? (
              <button
                className="ui tool"
                onClick={() => window.location.reload()}
              >
                Retry
              </button>
            ) : v.conflict ? (
              <button className="ui tool" onClick={() => setReload(true)}>
                {reloadAction}
              </button>
            ) : null}
          </div>
        )}
        <div className="desk">
          <section className="editor">
            <div className="bar documents">
              {v.board ? (
                <Tabs worksheet={worksheet} download={download} />
              ) : (
                <strong className="row">
                  <I n="file" />
                  {name}
                </strong>
              )}
              {focus && actions}
            </div>
            <div id="code" ref={box} />
            <div className="rail">
              <small
                aria-live="polite"
                className={
                  'row ' +
                  (temporary || v.dirty || v.conflict || v.storageError
                    ? 'alarm'
                    : 'ok')
                }
              >
                {!reader && v.saved === 'Saved' && !v.storageError && (
                  <I n="check" />
                )}
                {reader ? (v.dirty ? 'Unsaved draft' : 'Read-only') : v.saved}
              </small>
              <div className="row about">
                <button
                  className="ui"
                  title={help + ' · Help'}
                  aria-label="Help"
                  onClick={() => manualCopy('')}
                >
                  <I n="info" />
                  <span>{help}</span>
                </button>
                <EnvironmentPicker
                  view={v}
                  disabled={!session.current || !!reader}
                  onSelect={(name) => session.current?.selectEnvironment(name)}
                />
              </div>
              <small>{position(v.point)}</small>
            </div>
          </section>
          <PaneDivider />
          <section className="viewer">
            <div className="bar">
              <h2>Infoview</h2>
              <div className="seg" role="group" aria-label="Proof view">
                {(['Goal', 'Trace'] as const).map((t) => (
                  <button
                    key={t}
                    className="ui"
                    aria-pressed={layout === t}
                    onClick={() => present({ infoview: t })}
                  >
                    <I n={t === 'Goal' ? 'target' : 'path'} />
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {layout === 'Trace' &&
              ready &&
              trace.data &&
              trace.data.total > trace.data.steps.length && (
                <div className="traceRange">
                  <strong>
                    Step {trace.data.start + trace.data.active + 1} of{' '}
                    {trace.data.total}
                  </strong>
                  <span>
                    Showing {trace.data.start + 1}–
                    {trace.data.start + trace.data.steps.length}
                  </span>
                </div>
              )}
            <div className="scroll">
              <div className="state" aria-busy={pending}>
                {layout === 'Trace' && !fatal && ready ? (
                  <Timeline
                    fallback={<Goal goals={v.step!.goals} plain={plain} />}
                    trace={trace}
                    plain={plain}
                    issues={!!(errors || warnings)}
                    jump={(p) => session.current?.jump(p)}
                  />
                ) : !ready ? (
                  <p className="muted">
                    {reader
                      ? 'Take over editing to check this worksheet.'
                      : suspended
                        ? 'Checking is suspended for this worksheet. Editing and saving remain available. Resume checking from Worksheet actions.'
                        : fatal || v.problem
                          ? 'No current proof state.'
                          : warming
                            ? 'Loading the Mathlib environment… You can keep editing.'
                            : 'Checking the current position…'}
                  </p>
                ) : (
                  <Goal goals={v.step!.goals} plain={plain} />
                )}
              </div>
              <Disclosure kind="messages">
                <summary>
                  <I n="down" />
                  Messages{' '}
                  <small className={errors || warnings ? 'alarm' : ''}>
                    {v.messages.length}
                  </small>
                  {(errors > 0 || warnings > 0) && (
                    <small className="alarm">
                      {errors} {errors === 1 ? 'error' : 'errors'} · {warnings}{' '}
                      {warnings === 1 ? 'warning' : 'warnings'}
                    </small>
                  )}
                </summary>
                {reader ? (
                  <small>Read-only</small>
                ) : v.checking ? (
                  <small role="status">{v.checking}</small>
                ) : (
                  !errors &&
                  !warnings && (
                    <small className="row clear" role="status">
                      <I n="checkcircle" />
                      No errors or warnings
                    </small>
                  )
                )}
                {errors > 0 &&
                  v.environment === 'core' &&
                  v.messages.some(
                    (m) => m.severity === 1 && /Mathlib/.test(m.message),
                  ) && (
                    <p className="environmentNote">
                      {postgres
                        ? 'Use Set up Mathlib or Repair Mathlib in the editor footer, then refresh.'
                        : 'Select Mathlib in the editor footer to use Mathlib imports.'}
                    </p>
                  )}
                {errors > 0 &&
                  v.environment === 'mathlib' &&
                  v.messages.some(
                    (m) =>
                      m.severity === 1 &&
                      /imports are out of date|lake setup-file|object file .* does not exist/i.test(
                        m.message,
                      ),
                  ) && (
                    <p className="environmentNote">
                      Check the module name. If an installed module is missing,
                      run Mathlib setup with <code>--repair</code> and restart
                      Lean.
                    </p>
                  )}
                {v.messages.map((m, i) => (
                  <div key={i} className={'msg s' + m.severity}>
                    <button
                      className="ui tool"
                      onClick={() => session.current?.jump(m.range.start)}
                    >
                      {['', 'Error', 'Warning', 'Info', 'Hint'][m.severity] ||
                        'Message'}{' '}
                      · Line {m.range.start.line + 1}
                    </button>
                    <pre>{m.message}</pre>
                  </div>
                ))}
              </Disclosure>
            </div>
            <div className="rail">
              <button
                className="ui tool"
                aria-label="Plain text"
                title={
                  plain ? 'Show formatted goals' : 'Show original Lean text'
                }
                aria-pressed={plain}
                onClick={() =>
                  present({ format: plain ? 'Formatted' : 'Plain' })
                }
              >
                <I n="text" />
                {plain ? 'Formatted' : 'Plain text'}
              </button>
              <small>
                {ready && shown ? (
                  <>
                    {pending && <span className="updating">Updating… · </span>}
                    {position(shown)}
                  </>
                ) : suspended ? (
                  'Suspended'
                ) : reader ? (
                  'Read-only'
                ) : (
                  'Awaiting Lean'
                )}
              </small>
              <button
                className="ui tool copy"
                disabled={!ready || pending}
                title="Copy the worksheet, cursor position, goals and messages for ChatGPT"
                onClick={copy}
              >
                <I n="copy" />
                Copy
              </button>
            </div>
          </section>
        </div>
      </main>
      {reload && (
        <Confirm
          title={postgres ? 'Reload the saved copy?' : 'Reload the disk copy?'}
          action={reloadAction}
          cancel={() => setReload(false)}
          accept={() => session.current?.reload()}
        >
          Download any unsaved work first. Reloading replaces the editor
          contents with{' '}
          {postgres ? 'the saved database version' : 'the file on disk'}.
        </Confirm>
      )}
      {/* An invisible modal would block Settings on reload with a draft. */}
      {!covered && !worksheet.panel && history && session.current && (
        <History
          session={session.current}
          readOnly={!!reader}
          locked={!!reader || v.dirty || v.conflict}
          download={download}
          close={() => setHistory(false)}
        />
      )}
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </>
  )
}

import { EnvironmentPicker } from './components/EnvironmentPicker'
import { History } from './features/history/History'
import { Confirm } from './components/Confirm'
import { Timeline, useTrace } from './features/trace/Timeline'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { Goal } from './features/infoview/Goal'
import { usePref, preference } from './hooks/usePref'
import { api } from './services/api'
import { Brand, I } from './components/art'
import { palette } from './features/editor/editor'
import { start, initial, warning } from './services/session'
function download(text: string) {
  const a = document.createElement('a')
  const uri = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
  )
  a.download = 'Workspace.lean'
  a.href = uri
  a.click()
  setTimeout(() => URL.revokeObjectURL(uri), 5000)
}
export function App() {
  const [mode, setMode] = usePref('mode', 'Light'),
    [layout, setLayout] = usePref(
      'infoview',
      preference('layout', 'Goal') === 'History' ? 'Trace' : 'Goal',
    ),
    [format, setFormat] = usePref('format', 'Formatted')
  const [system, setSystem] = useState(
    matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const dark = mode === 'Dark' || (mode === 'System' && system),
    plain = format === 'Plain'
  const box = useRef<HTMLDivElement>(null),
    session = useRef<ReturnType<typeof start> | null>(null),
    modal = useRef<HTMLDialogElement>(null)
  const [v, set] = useState(initial),
    [history, setHistory] = useState(false),
    [reload, setReload] = useState(false),
    [fatal, setFatal] = useState(''),
    [notice, say] = useState(''),
    [manual, show] = useState('')
  useEffect(() => {
    const q = matchMedia('(prefers-color-scheme: dark)')
    q.onchange = (e) => setSystem(e.matches)
    let active = true
    const current = box.current!
    if (!session.current)
      api('load')
        .then((f) => {
          if (!active) return
          session.current = start(current, f, set)
          if (session.current.drafts.length) setHistory(true)
        })
        .catch((e) => {
          if (active) setFatal(e.message)
        })
    return () => {
      active = false
      q.onchange = null
      // Fast Refresh reruns effects on the same mounted editor.
      if (!current.isConnected) {
        session.current?.dispose()
        session.current = null
      }
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    palette(dark)
  }, [dark])
  async function copy() {
    if (!session.current || !v.step || pending) return
    const text = [
      v.engine +
        ' · Practice/Workspace.lean · line ' +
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
      show(text)
      modal.current?.showModal()
    }
  }
  const modes = ['Light', 'Dark', 'System']
  const next = modes[(modes.indexOf(mode) + 1) % 3]
  const position = (p: typeof v.point) =>
    'Ln ' + (p.line + 1) + ', Col ' + (p.character + 1)
  const ready = !!v.step && !v.problem
  const [warming, setWarming] = useState(false)
  useEffect(() => {
    if (ready || fatal || v.problem || v.environment === 'core') {
      setWarming(false)
      return
    }
    const timer = window.setTimeout(() => setWarming(true), 700)
    return () => window.clearTimeout(timer)
  }, [ready, fatal, v.problem, v.environment])
  const moving =
    !!v.step &&
    (v.step.line !== v.point.line || v.step.character !== v.point.character)
  const trace = useTrace(
    layout === 'Trace' && ready ? v.step : undefined,
    moving,
  )
  const shown = trace.shown ?? v.step
  const pending = moving || shown !== v.step
  useEffect(() => {
    document.title = (v.dirty ? '• ' : '') + 'Workspace.lean · Learning Lean'
  }, [v.dirty])
  const errors = v.messages.filter((d) => d.severity === 1).length
  const warnings = v.messages.filter((d) => d.severity === 2).length
  return (
    <>
      <header>
        <Brand />
        <span className="pipe" />
        <div className="row crumb">
          Practice <I n="next" />
          Workspace.lean
        </div>
        <nav className="nav">
          <EnvironmentPicker
            view={v}
            disabled={!session.current}
            onSelect={(name) => session.current?.selectEnvironment(name)}
          />
          <button
            className="ui tool"
            onClick={() => setMode(next)}
            title={'Switch to ' + next.toLowerCase() + ' mode'}
          >
            <I n={mode === 'System' ? 'monitor' : dark ? 'moon' : 'sun'} />
            {mode}
          </button>
          <button
            className="ui icon"
            title="Help"
            aria-label="Help"
            onClick={() => {
              show('')
              modal.current?.showModal()
            }}
          >
            <I n="help" />
          </button>
        </nav>
      </header>
      <main>
        <div className="spread row workspace">
          <h1>Proof workspace</h1>
          <div className="row status">
            <span
              aria-live="polite"
              className={
                'row ' + (v.problem || fatal ? 'alarm' : ready ? 'ok' : '')
              }
            >
              <span className="dot" />
              {v.engine} ·{' '}
              {fatal
                ? 'Unavailable'
                : v.problem
                  ? 'Check paused'
                  : ready
                    ? 'Connected'
                    : 'Checking…'}
            </span>
            <button
              className="ui tool"
              disabled={!session.current}
              onClick={() => session.current?.restart()}
            >
              <I n="restart" />
              Restart Lean
            </button>
          </div>
        </div>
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
                Reload disk copy
              </button>
            ) : null}
          </div>
        )}
        <div className="desk">
          <section className="editor">
            <div className="bar">
              <strong>
                <I n="file" />
                Workspace.lean
              </strong>
              <div className="row">
                <button
                  className="ui tool"
                  disabled={!session.current}
                  onClick={() => setHistory(true)}
                >
                  History{v.recovery ? ' (' + v.recovery + ')' : ''}
                </button>
                <button
                  className="ui tool"
                  disabled={!session.current}
                  onClick={() => download(session.current!.ed.getValue())}
                >
                  <I n="save" />
                  Download
                </button>
              </div>
            </div>
            <div id="code" ref={box} />
            <div className="rail">
              <small
                aria-live="polite"
                className={v.dirty || v.conflict ? 'alarm' : 'ok'}
              >
                {v.saved}
              </small>
              <small>{position(v.point)}</small>
            </div>
          </section>
          <section className="viewer">
            <div className="bar">
              <strong>
                <I n="target" />
                Infoview
              </strong>
              <div className="row">
                <div className="seg small">
                  {['Goal', 'Trace'].map((t) => (
                    <button
                      key={t}
                      className="ui"
                      aria-pressed={layout === t}
                      onClick={() => setLayout(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <button
                  className="ui tool"
                  title="Plain text"
                  aria-pressed={plain}
                  onClick={() => setFormat(plain ? 'Formatted' : 'Plain')}
                >
                  <I n="code" />
                  Plain text
                </button>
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
                    {fatal || v.problem
                      ? 'No current proof state.'
                      : warming
                        ? 'Loading the Mathlib environment… You can keep editing.'
                        : 'Checking the current position…'}
                  </p>
                ) : (
                  <Goal goals={v.step!.goals} plain={plain} />
                )}
              </div>
              <div className="messages">
                <strong>Messages</strong>
                {v.checking ? (
                  <small role="status">{v.checking}</small>
                ) : (
                  <small role="status">
                    {errors} {errors === 1 ? 'error' : 'errors'} · {warnings}{' '}
                    {warnings === 1 ? 'warning' : 'warnings'}
                  </small>
                )}
                {errors > 0 &&
                  v.environment === 'core' &&
                  v.messages.some(
                    (m) => m.severity === 1 && /Mathlib/.test(m.message),
                  ) && (
                    <p className="environmentNote">
                      Select Mathlib in the header to use Mathlib imports.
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
              </div>
            </div>
            <div className="rail">
              <button
                className="ui tool"
                disabled={!ready || pending}
                title="Copy the worksheet, cursor position, goals and messages for ChatGPT"
                onClick={copy}
              >
                <I n="copy" />
                Copy
              </button>
              <small>
                {ready && shown ? (
                  <>
                    {pending && <span className="updating">Updating… · </span>}
                    {position(shown)}
                  </>
                ) : (
                  'Awaiting Lean'
                )}
              </small>
            </div>
          </section>
        </div>
        <footer>
          <span>Local worksheet · Practice/Workspace.lean</span>
          <span>
            Unicode input · Type <code>\to</code> then press Tab for →
          </span>
        </footer>
      </main>
      <dialog ref={modal}>
        <div className="row spread">
          <h2>{manual ? 'Copy manually' : 'Using the workspace'}</h2>
          <button
            className="ui icon"
            onClick={() => modal.current?.close()}
            aria-label="Close"
          >
            <I n="x" />
          </button>
        </div>
        {manual ? (
          <textarea
            readOnly
            value={manual}
            onFocus={(e) => e.target.select()}
          />
        ) : (
          <>
            <p>
              Click after <code>by</code> or a tactic to see the local goal.
              Trace lists steps in the selected proof in source order. Click a
              step to inspect it. Plain text shows Lean’s original goal strings.
            </p>
            <p>
              Choose Core for the lightweight Playground. Mathlib uses your
              worksheet’s imports. Add{' '}
              <code>import Mathlib.Data.Set.Image</code> at the top for set
              images or <code>import Mathlib</code> for the full library.
              Switching environments preserves the current editor and never
              inserts code.
            </p>
            <p>
              Disk autosave waits 1.5 seconds. Automatic history keeps at most
              one revision every 10 seconds. Ctrl+S saves immediately and keeps
              the previous disk copy when the text changes. Choose All saves in
              History to see every retained revision. Only open code you trust.
              Lean runs locally with your account’s permissions.
            </p>
            <p>
              Try <code>\forall</code>, <code>\r</code> or <code>\_1</code>{' '}
              followed by Tab. Use Ctrl+F to search. Hover over a name to see
              its type and any documentation from Lean.
            </p>
            <p>
              Ctrl+/ toggles line comments. Ctrl+K, Ctrl+C adds them and Ctrl+K,
              Ctrl+U removes them. Shift+Alt+A toggles a block comment around
              the selection. Ctrl+Z undoes either change.
            </p>
            <p>
              “No goals” applies at the cursor. Check all messages and look for
              placeholders. Copy puts the entire file, goals and messages to
              your clipboard. Nothing is sent.
            </p>
          </>
        )}
      </dialog>
      {reload && (
        <Confirm
          title="Reload the disk copy?"
          action="Reload disk copy"
          cancel={() => setReload(false)}
          accept={() => session.current?.reload()}
        >
          Download any unsaved work first. Reloading replaces the editor
          contents with the file on disk.
        </Confirm>
      )}
      {history && session.current && (
        <History
          session={session.current}
          locked={v.dirty || v.conflict}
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

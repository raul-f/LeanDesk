import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Brand, I } from './art'
import { palette } from './editor'
import { api, start, initial, type Step } from './session'
function preference(k: string, fallback: string) {
  try {
    return localStorage.getItem('desk.' + k) || fallback
  } catch {
    return fallback
  }
}
function usePref(key: string, def: string) {
  const [v, set] = useState(() => preference(key, def))
  return [
    v,
    (x: string) => {
      set(x)
      try {
        localStorage.setItem('desk.' + key, x)
      } catch {}
    },
  ] as const
}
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
function Goal({ goals, plain }: { goals: Step['goals']; plain: boolean }) {
  if (!goals)
    return (
      <p className="muted">
        Move the cursor into a tactic proof, for example just after{' '}
        <code>by</code>. Messages for the file appear below.
      </p>
    )
  if (!goals.length)
    return (
      <div className="goal">
        <strong className="row">
          <I n="check" />
          No goals at this position
        </strong>
      </div>
    )
  if (plain) return <pre>{goals.join('\n\n')}</pre>
  return (
    <>
      {goals.map((text, i) => {
        const split = text.match(/^([\s\S]*?)(?:^|\n)⊢ ([\s\S]*)$/)
        if (!split || split[1].includes('⊢')) return <pre key={i}>{text}</pre>
        const [, local, target] = split
        return (
          <section key={i} className="proof">
            <div className="goal">
              <div className="caption spread">
                {i === 0 ? 'Current goal' : 'Goal ' + (i + 1)}
                <small>
                  {i + 1} of {goals.length}
                </small>
              </div>
              <div className="formula">
                <span className="turn">⊢</span>
                {target}
              </div>
            </div>
            {local && (
              <details open>
                <summary>Hypotheses &amp; variables</summary>
                <div className="ctx">
                  {local.split('\n').map((line, k) => {
                    const j = line.indexOf(' : ')
                    return (
                      <div key={k}>
                        {j > 0 ? (
                          <>
                            <span className="bound">{line.slice(0, j)}</span>
                            {line.slice(j)}
                          </>
                        ) : (
                          line
                        )}
                      </div>
                    )
                  })}
                </div>
              </details>
            )}
          </section>
        )
      })}
    </>
  )
}
function App() {
  const [theme, setTheme] = usePref('theme', 'Folio'),
    [mode, setMode] = usePref('mode', 'Light'),
    [layout, setLayout] = usePref('layout', 'Goal'),
    [format, setFormat] = usePref('format', 'Formatted')
  const [system, setSystem] = useState(
    matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const dark = mode === 'Dark' || (mode === 'System' && system),
    trace = theme === 'Trace',
    plain = format === 'Plain'
  const box = useRef<HTMLDivElement>(null),
    session = useRef<ReturnType<typeof start> | null>(null),
    modal = useRef<HTMLDialogElement>(null)
  const [v, set] = useState(initial),
    [fatal, setFatal] = useState(''),
    [notice, say] = useState(''),
    [manual, show] = useState('')
  useEffect(() => {
    const q = matchMedia('(prefers-color-scheme: dark)')
    q.onchange = (e) => setSystem(e.matches)
    api('load')
      .then((f) => {
        session.current = start(box.current!, f, set)
      })
      .catch((e) => setFatal(e.message))
  }, [])
  useLayoutEffect(() => {
    document.documentElement.className = [
      trace ? 'trace' : '',
      dark ? 'dark' : '',
    ].join(' ')
    palette(dark, trace)
  }, [dark, trace])
  async function copy() {
    if (!session.current || !v.step) return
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
        : v.step.goals.join('\n\n') || 'No goals',
      'Messages',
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
  const location =
    'Ln ' + (v.point.line + 1) + ', Col ' + (v.point.character + 1)
  const ready = !!v.step && !v.problem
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
          <div className="seg">
            {['Folio', 'Trace'].map((t, i) => (
              <button
                key={t}
                className="ui"
                aria-pressed={t === theme}
                onClick={() => setTheme(t)}
              >
                <I n={i ? 'path' : 'book'} />
                {t}
              </button>
            ))}
          </div>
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
                : v.conflict
                  ? 'Paused'
                  : v.problem
                    ? 'Offline'
                    : ready
                      ? 'Connected'
                      : 'Checking…'}
            </span>
            <button
              className="ui tool"
              disabled={!session.current || v.conflict}
              onClick={() => session.current?.restart()}
            >
              <I n="restart" />
              Restart Lean
            </button>
          </div>
        </div>
        {(v.problem || fatal) && (
          <div className="banner" role="alert">
            {fatal || v.problem}{' '}
            {fatal ? (
              <button
                className="ui tool"
                onClick={() => window.location.reload()}
              >
                Retry
              </button>
            ) : v.conflict ? (
              <button
                className="ui tool"
                onClick={() => session.current?.reload()}
              >
                Reload disk copy
              </button>
            ) : (
              <span>Retrying automatically.</span>
            )}
          </div>
        )}
        <div className="desk">
          <section className="editor">
            <div className="bar">
              <strong>
                <I n="file" />
                Workspace.lean
              </strong>
              <button
                className="ui tool"
                disabled={!session.current}
                onClick={() => download(session.current!.ed.getValue())}
              >
                <I n="save" />
                Download
              </button>
            </div>
            <div id="code" ref={box} />
            <div className="rail">
              <small className={v.dirty || v.conflict ? 'alarm' : 'ok'}>
                {v.saved}
              </small>
              <small>{location}</small>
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
                  {['Goal', 'History'].map((t) => (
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
            <div className="scroll">
              <div className="state">
                {!ready ? (
                  <p className="muted">
                    {fatal || v.problem
                      ? 'No current proof state.'
                      : 'Checking the current position…'}
                  </p>
                ) : layout === 'Goal' ? (
                  <Goal goals={v.step!.goals} plain={plain} />
                ) : (
                  <>
                    <p className="muted">
                      Last 10 proof positions visited. Editing resets this list.
                    </p>
                    {!v.history.length && <p>Move into a proof to begin.</p>}
                    {v.history.map((h) => (
                      <div key={h.line + '-' + h.character} className="entry">
                        <button
                          className="ui tool"
                          onClick={() => session.current?.jump(h)}
                        >
                          Line {h.line + 1} · Column {h.character + 1}
                        </button>
                        <Goal goals={h.goals} plain={plain} />
                      </div>
                    ))}
                  </>
                )}
              </div>
              <div className="messages">
                <strong>Messages</strong>
                {ready && (
                  <small>
                    {errors} errors · {warnings} warnings
                  </small>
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
                disabled={!ready}
                title="Copy the worksheet, goals and diagnostics to the clipboard"
                onClick={copy}
              >
                <I n="copy" />
                Copy for ChatGPT
              </button>
              <small>{ready ? location : 'Awaiting Lean'}</small>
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
              History records positions you inspect in this revision. Plain text
              shows Lean’s original goal strings.
            </p>
            <p>
              Edits save automatically. Ctrl+S saves immediately. Download keeps
              a separate copy. Only open code you trust. Lean runs locally with
              your account’s permissions.
            </p>
            <p>
              Try <code>\forall</code>, <code>\r</code> or <code>\_1</code>{' '}
              followed by Tab. Use Ctrl+F to search.
            </p>
            <p>
              “No goals” applies at the cursor. Check all messages and look for
              placeholders. Copy for ChatGPT copies the entire file, goals and
              messages to your clipboard. Nothing is sent.
            </p>
          </>
        )}
      </dialog>
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

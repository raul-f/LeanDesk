import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EnvironmentPicker } from './components/EnvironmentPicker'
import { Brand, I } from './components/art'
import { palette } from './features/editor/editor'
import { Playground } from './features/playground/Playground'
import { useWorksheet } from './features/playground/useWorksheet'
import { usePref } from './hooks/usePref'

export function App() {
  const worksheet = useWorksheet()
  const { v, session } = worksheet
  const [mode, setMode] = usePref('mode', 'Light')
  const modal = useRef<HTMLDialogElement>(null)
  const [manual, show] = useState('')
  const [system, setSystem] = useState(
    matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const dark = mode === 'Dark' || (mode === 'System' && system)
  useEffect(() => {
    const q = matchMedia('(prefers-color-scheme: dark)')
    q.onchange = (e) => setSystem(e.matches)
    return () => {
      q.onchange = null
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    palette(dark)
  }, [dark])
  const modes = ['Light', 'Dark', 'System']
  const next = modes[(modes.indexOf(mode) + 1) % 3]

  function openDialog(text: string) {
    show(text)
    modal.current?.showModal()
  }
  return (
    <>
      <header>
        <Brand />
        <span className="pipe" />
        <div className="row crumb">
          {v.board ? 'Playground' : 'Practice'} <I n="next" />
          <span className="sheetTitle">
            {v.board?.tabs.find((t) => t.id === v.board?.active)?.title ??
              'Workspace.lean'}
          </span>
        </div>
        <nav className="nav">
          <EnvironmentPicker
            view={v}
            disabled={!session.current || !!(v.board && !v.board.writer)}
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
            onClick={() => openDialog('')}
          >
            <I n="help" />
          </button>
        </nav>
      </header>

      <Playground worksheet={worksheet} manualCopy={openDialog} />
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
              {v.storage === 'postgres'
                ? 'LeanDesk uses Mathlib when installed and Core otherwise. Use Worksheet actions to pause checking or change the number of worksheets kept in memory.'
                : 'Choose Core for the lightweight Playground.'}{' '}
              Mathlib uses your worksheet’s imports. Add{' '}
              <code>import Mathlib.Data.Set.Image</code> at the top for set
              images or <code>import Mathlib</code> for the full library.
              LeanDesk keeps your imports unchanged.
            </p>
            <p>
              {v.storage === 'temporary'
                ? 'Temporary editing is active. Download a copy before closing.'
                : 'Autosave waits 1.5 seconds. Ctrl+S saves immediately. Automatic history samples the previous saved version every 10 seconds.'}
              {v.storage === 'postgres'
                ? ' History belongs to this browser tab. PostgreSQL stores all open worksheets. Use Alt+N to create one, Alt+J to duplicate, Alt+P to pin, Alt+W to close and Alt+U to reopen. Alt+R also works if available. Alt+Up and Alt+Down switch tabs. '
                : ' '}
              Only open code you trust. Lean runs locally with your account’s
              permissions.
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
    </>
  )
}

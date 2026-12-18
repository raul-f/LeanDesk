import { useEffect, useRef, useState } from 'react'
import { Brand, I } from './components/art'
import { Playground } from './features/playground/Playground'
import { useWorksheet } from './features/playground/useWorksheet'
import {
  Settings,
  settingsSections,
  type SettingsSection,
  Shortcuts,
} from './features/settings/Settings'
import { useAppearance } from './features/settings/useAppearance'

// Navigation belongs to this tab. Never persist editing credentials here.
function initialSection(): SettingsSection | null {
  try {
    const page = sessionStorage.getItem('desk.settingsSection')
    return settingsSections.find((section) => section === page) ?? null
  } catch {}
  return null
}

export function App() {
  const worksheet = useWorksheet()
  const { v, session, fatal, setPanel } = worksheet
  const a = useAppearance(worksheet)
  const [section, select] = useState(initialSection)
  const settings = section !== null
  function navigate(page: SettingsSection | null) {
    select(page)
    try {
      if (page) sessionStorage.setItem('desk.settingsSection', page)
      else sessionStorage.removeItem('desk.settingsSection')
    } catch {}
  }
  const modal = useRef<HTMLDialogElement>(null)
  const [manual, show] = useState('')
  const [shortcuts, setShortcuts] = useState(false)
  function openDialog(text: string, keys = false) {
    show(text)
    setShortcuts(keys)
    modal.current?.showModal()
  }
  const reader = !!v.board && !v.board.writer
  const suspended = !!v.board?.tabs.find((t) => t.id === v.board?.active)
    ?.suspended
  const status = reader
    ? 'Read-only'
    : suspended
      ? 'Suspended'
      : fatal
        ? 'Unavailable'
        : v.problem
          ? 'Check paused'
          : v.step
            ? 'Connected'
            : 'Checking…'
  function playground() {
    navigate(null)
    requestAnimationFrame(() => {
      session.current?.ed.layout()
      session.current?.ed.focus()
    })
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        document.querySelector('dialog[open]')
      )
        return
      // Monaco consumes Escape even with the editor alone focused. Its
      // search, completion and hover widgets still get the first Escape.
      if (
        !settings &&
        document.querySelector(
          '#code .find-widget.visible, .suggest-widget.visible, .monaco-hover:not(.hidden)',
        )
      )
        return
      if (settings) playground()
      else if (a.focused) a.toggleFocus()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  })
  return (
    <>
      <header>
        <button
          className="ui home"
          aria-label="LeanDesk Playground"
          onClick={playground}
        >
          <Brand />
        </button>
        <nav aria-label="Main">
          <button
            className="ui"
            aria-current={!settings ? 'page' : undefined}
            onClick={playground}
          >
            <I n="play" />
            Playground
          </button>
          <button
            className="ui"
            aria-current={settings ? 'page' : undefined}
            onClick={() => navigate(section ?? 'Appearance')}
          >
            <I n="settings" />
            Settings
          </button>
        </nav>
        <div className="row headTools">
          <button
            className="ui connection"
            title={v.engine + ' · ' + status + ' · Restart Lean'}
            aria-label="Restart Lean"
            disabled={!session.current || reader || suspended || !!fatal}
            onClick={() => session.current?.restart()}
          >
            <span
              className={
                'dot ' +
                (v.problem || fatal ? 'failed' : !v.step ? 'waiting' : '')
              }
            />
            <span>{v.engine}</span>
            <span aria-live="polite" className="sr">
              {status}
            </span>
            <I n="restart" />
          </button>
          <span className="pipe" />
          {!settings && (
            <button
              className="ui icon"
              aria-label="Focus mode"
              aria-pressed={a.focused}
              title={a.focused ? 'Exit Focus mode · Esc' : 'Enter Focus mode'}
              onClick={a.toggleFocus}
            >
              <I n={a.focused ? 'reduce' : 'expand'} />
            </button>
          )}
          {v.board?.writer && (
            <button
              className="ui icon"
              title="Trash"
              aria-label="Trash"
              disabled={v.pending}
              onClick={() => {
                navigate(null)
                setPanel('trash')
              }}
            >
              <I n="trash" />
            </button>
          )}
          <button
            className="ui icon"
            title="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
            onClick={() => openDialog('', true)}
          >
            <I n="keys" />
          </button>
          <button
            className="ui icon"
            title={a.dark ? 'Use light mode' : 'Use dark mode'}
            aria-label={a.dark ? 'Use light mode' : 'Use dark mode'}
            disabled={!session.current}
            onClick={() => a.change({ mode: a.dark ? 'Light' : 'Dark' })}
          >
            <I n={a.dark ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>
      <div className="playPage" inert={settings} data-covered={settings}>
        <Playground
          worksheet={worksheet}
          covered={settings}
          manualCopy={openDialog}
          focus={a.focused}
          ornament={a.ornament}
        />
      </div>
      {settings && (
        <Settings
          a={a}
          worksheet={worksheet}
          page={section}
          select={navigate}
        />
      )}
      <dialog ref={modal}>
        <div className="row spread">
          <h2>
            {manual
              ? 'Copy manually'
              : shortcuts
                ? 'Keyboard shortcuts'
                : 'Using the workspace'}
          </h2>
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
        ) : shortcuts ? (
          <Shortcuts managed={!!v.board} />
        ) : (
          <>
            <p>
              Use the corners in the header to toggle Focus mode. Escape exits
              Focus. Click after <code>by</code> or a tactic to see the local
              goal. Trace lists steps in the selected proof in source order.
              Click a step to inspect it. Plain text shows Lean’s original goal
              strings.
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
                ? ' History belongs to this browser tab. PostgreSQL stores all open worksheets. Open Keyboard shortcuts for the worksheet commands. '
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

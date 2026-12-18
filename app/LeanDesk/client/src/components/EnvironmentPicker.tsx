import { useRef } from 'react'
import type { Environment } from '@leandesk/shared'
import type { View } from '../services/session'

type Props = {
  view: View
  disabled: boolean
  onSelect: (name: Environment) => void
}

export function EnvironmentPicker({ view, disabled, onSelect }: Props) {
  const setup = useRef<HTMLDialogElement>(null)
  const repair = view.mathlib === 'damaged'
  const command = view.container
    ? 'docker compose run --rm --no-deps leandesk node scripts/mathlib.mjs' +
      (repair ? ' --repair' : '')
    : (navigator.platform.startsWith('Win')
        ? 'npm.cmd run mathlib'
        : 'npm run mathlib') + (repair ? ' -- --repair' : '')
  return (
    <>
      {view.storage === 'postgres' ? (
        view.mathlib === 'ready' ? (
          <span className="ok">Mathlib</span>
        ) : (
          <button
            className="ui tool setup"
            title={repair ? 'Core · Repair Mathlib' : 'Core · Set up Mathlib'}
            aria-label={
              repair ? 'Core · Repair Mathlib' : 'Core · Set up Mathlib'
            }
            onClick={() => setup.current?.showModal()}
          >
            Core<span> · {repair ? 'Repair Mathlib' : 'Set up Mathlib'}</span>
          </button>
        )
      ) : (
        <select
          aria-label="Lean environment"
          className="environment"
          disabled={disabled}
          value={view.environment}
          onChange={(e) => {
            if (e.target.value === 'core') onSelect('core')
            else if (view.mathlib === 'ready') onSelect('mathlib')
            else setup.current?.showModal()
          }}
        >
          <option value="core">Core</option>
          <option value="mathlib">
            {view.mathlib === 'ready'
              ? 'Mathlib'
              : repair
                ? 'Repair Mathlib…'
                : 'Set up Mathlib…'}
          </option>
        </select>
      )}
      <dialog className="mathSetup" ref={setup} aria-labelledby="setup-title">
        <h2 id="setup-title">{repair ? 'Repair Mathlib' : 'Set up Mathlib'}</h2>
        <p>
          Prepare Mathlib 4.37.0 for{' '}
          {view.container ? 'Docker' : 'this computer'}. Allow 12–15 GiB of free
          space. Core stays available without this download.
        </p>
        <p>
          In a second terminal, run this command from the LeanDesk application
          folder.
        </p>
        <pre>
          <code>{command}</code>
        </pre>
        <p>
          When setup succeeds, wait until the editor shows “Saved”, refresh this
          page
          {view.storage === 'postgres'
            ? ' to use Mathlib automatically'
            : ' and select Mathlib'}
          . Your worksheet and history stay in place.
        </p>
        <button
          type="button"
          className="ui tool primary"
          onClick={() => setup.current?.close()}
        >
          Close
        </button>
      </dialog>
    </>
  )
}

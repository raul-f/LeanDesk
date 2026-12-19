import { useRef, useState, useLayoutEffect, type ReactNode } from 'react'
import { I, Seal, Wave } from '../../components/art'
import {
  books,
  monos,
  modes,
  schemes,
  defaults,
  retentionDays,
  dailyChoices,
  weeklyChoices,
  maxPreamble,
  startingText,
  starters,
  spacing,
  type SettingsData,
} from '@leandesk/shared'
import type { useWorksheet } from '../playground/useWorksheet'
import { Confirm } from '../../components/Confirm'
import type { useAppearance } from './useAppearance'
import { Archives } from './Archives'
import './settings.css'

type Options = SettingsData['editor']
type Worksheet = ReturnType<typeof useWorksheet>

function Field({
  name,
  children,
  note,
}: {
  name: string
  children: ReactNode
  note?: string
}) {
  return (
    <div className="field">
      <div>
        {name}
        {note && <p>{note}</p>}
      </div>
      {children}
    </div>
  )
}
function Toggle({
  label,
  value,
  change,
  note,
}: {
  label: string
  value: boolean
  change: () => void
  note?: string
}) {
  return (
    <Field name={label} note={note}>
      <button
        className="ui switch"
        role="switch"
        aria-label={label}
        aria-checked={value}
        onClick={change}
      >
        <span />
      </button>
    </Field>
  )
}
function Face<T extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string
  options: readonly T[]
  value: T
  change: (v: T) => void
}) {
  return (
    <Field name={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(options[e.target.selectedIndex])}
      >
        {options.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </Field>
  )
}
function Size({
  label,
  value,
  change,
}: {
  label: string
  value: number
  change: (v: number) => void
}) {
  return (
    <Field name={label}>
      <div className="stepper">
        <button
          className="ui"
          aria-label={'Decrease ' + label.toLowerCase()}
          disabled={value <= 12}
          onClick={() => change(value - 1)}
        >
          −
        </button>
        <output>{value} px</output>
        <button
          className="ui"
          aria-label={'Increase ' + label.toLowerCase()}
          disabled={value >= 28}
          onClick={() => change(value + 1)}
        >
          +
        </button>
      </div>
    </Field>
  )
}
export function Shortcuts({ managed }: { managed: boolean }) {
  const keys = [
    ['Leave Focus mode', 'Esc'],
    ['Save now', 'Ctrl S'],
    ['Undo', 'Ctrl Z'],
    ['Redo', 'Ctrl Y'],
    ['Find', 'Ctrl F'],
    ['Toggle line comment', 'Ctrl /'],
    ['Toggle block comment', 'Shift Alt A'],
    ['Complete Unicode abbreviation', 'Tab'],
    ...(managed
      ? [
          ['New worksheet', 'Alt N'],
          ['Duplicate worksheet', 'Alt J'],
          ['Pin or unpin', 'Alt P'],
          ['Close worksheet', 'Alt W'],
          ['Reopen last closed', 'Alt U'],
          ['Next worksheet', 'Alt ↓'],
          ['Previous worksheet', 'Alt ↑'],
        ]
      : []),
  ]
  return (
    <div className="shortcuts">
      {keys.map(([name, key]) => (
        <Field name={name} key={name}>
          <span>
            {key.split(' ').map((k) => (
              <kbd key={k}>{k}</kbd>
            ))}
          </span>
        </Field>
      ))}
      {managed && (
        <p>
          Alt+R also reopens a worksheet if your system passes the shortcut to
          LeanDesk.
        </p>
      )}
    </div>
  )
}

export const settingsSections = [
  'Appearance',
  'Editor',
  'Storage & recovery',
  'Shortcuts',
] as const
export type SettingsSection = (typeof settingsSections)[number]

export function Settings({
  page,
  select,
  a,
  worksheet,
}: {
  a: ReturnType<typeof useAppearance>
  worksheet: Worksheet
  page: SettingsSection
  select: (page: SettingsSection) => void
}) {
  const { v, session } = worksheet
  const { settings, board } = v
  const [confirming, confirm] = useState(false)
  const root = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    root.current?.scrollTo(0, 0)
  }, [page])
  const reset = () => {
    confirm(false)
    if (page === 'Appearance') a.change(defaults.appearance)
    else if (page === 'Editor') {
      const { starter, custom } = settings.editor
      session.current?.configure({
        ...settings,
        editor:
          board && !board.writer
            ? { ...defaults.editor, starter, custom }
            : defaults.editor,
      })
    } else if (page === 'Storage & recovery')
      session.current?.configure({ ...settings, storage: defaults.storage })
  }
  const writable = !!board?.writer
  const resettable =
    page === 'Appearance' ||
    page === 'Editor' ||
    (page === 'Storage & recovery' && writable)
  return (
    <main className="settings" ref={root}>
      <div className="prefs">
        <aside>
          <h1>Settings</h1>
          <nav aria-label="Settings sections">
            {settingsSections.map((n, i) => (
              <button
                key={n}
                className="ui"
                aria-pressed={page === n}
                onClick={() => select(n)}
              >
                <I n={['palette', 'code', 'time', 'keys'][i]} />
                {n}
              </button>
            ))}
          </nav>
          {a.ornament && <Seal />}
        </aside>
        <section className="prefsPanel">
          <div className="row spread">
            <h2>{page}</h2>
            {resettable && (
              <button
                className="ui tool"
                disabled={!session.current}
                onClick={() =>
                  page === 'Editor' && settings.editor.custom && writable
                    ? confirm(true)
                    : reset()
                }
              >
                <I n="restart" />
                Reset
              </button>
            )}
          </div>
          {page !== 'Shortcuts' && (
            <div className="prefStatus" role="status">
              {v.settingsError ? (
                <>
                  <span className="alarm">{v.settingsError}</span>{' '}
                  {writable && (
                    <button
                      className="ui tool"
                      onClick={() => session.current?.retrySettings()}
                    >
                      Retry settings
                    </button>
                  )}
                </>
              ) : !session.current ? (
                worksheet.fatal || 'Opening settings…'
              ) : !board ? (
                'Local browser settings'
              ) : !writable ? (
                'Read-only · Preview changes in this tab only.'
              ) : v.settingsPending ? (
                'Saving settings…'
              ) : (
                <>
                  <I n="checkcircle" /> Saved to Playground
                </>
              )}
            </div>
          )}
          {confirming && (
            <Confirm
              title="Reset editor settings?"
              action="Reset editor"
              cancel={() => confirm(false)}
              accept={reset}
            >
              This also removes your custom preamble. Existing worksheets stay
              unchanged.
            </Confirm>
          )}
          {!session.current && page !== 'Shortcuts' ? null : page ===
            'Appearance' ? (
            <>
              <h3>Color scheme</h3>
              <div className="schemes">
                {schemes.map((n, i) => (
                  <button
                    key={n}
                    className="ui"
                    aria-pressed={n === a.color}
                    onClick={() => a.change({ palette: n })}
                  >
                    <span
                      className="chip"
                      style={{
                        background: (a.dark
                          ? ['#80dfc2', '#8ccdfc', '#f2a777', '#bcb2ff']
                          : ['#11695c', '#285f86', '#98432b', '#6653b5'])[i],
                      }}
                    >
                      <Wave />
                    </span>
                    <span className="row spread">
                      {n}
                      {n === a.color && <I n="checkcircle" />}
                    </span>
                  </button>
                ))}
              </div>
              <Field name="Mode">
                <div className="seg">
                  {modes.map((m, i) => (
                    <button
                      key={m}
                      className="ui"
                      aria-pressed={a.mode === m}
                      onClick={() => a.change({ mode: m })}
                    >
                      <I n={['sun', 'moon', 'monitor'][i]} />
                      {m}
                    </button>
                  ))}
                </div>
              </Field>
              <Toggle
                label="Focus mode"
                note="Only on this device."
                value={a.focused}
                change={a.toggleFocus}
              />
              <Toggle
                label="Mathematical ornament"
                value={a.ornament}
                change={() => a.change({ ornament: !a.ornament })}
              />
              <Face
                label="Proof typeface"
                options={books}
                value={a.book}
                change={(proofFont) => a.change({ proofFont })}
              />
              <Size
                label="Proof size"
                value={a.proofSize}
                change={(proofSize) => a.change({ proofSize })}
              />
              <Face
                label="Editor typeface"
                options={monos}
                value={a.mono}
                change={(codeFont) => a.change({ codeFont })}
              />
              <Size
                label="Editor size"
                value={a.codeSize}
                change={(codeSize) => a.change({ codeSize })}
              />
              <Face
                label="Proof view"
                options={['Goal', 'Trace'] as const}
                value={settings.appearance.infoview}
                change={(infoview) => a.change({ infoview })}
              />
              <Face
                label="Proof display"
                options={['Formatted', 'Plain'] as const}
                value={settings.appearance.format}
                change={(format) => a.change({ format })}
              />
              <div className="sample">
                <div>
                  <span>theorem</span> <b>reflect_swap</b> (c x y : V)
                </div>
                <div>
                  <span className="turn">⊢</span> reflect c (reflect c x) = x
                </div>
              </div>
            </>
          ) : page === 'Editor' ? (
            <EditorSettings worksheet={worksheet} />
          ) : page === 'Storage & recovery' ? (
            <Storage worksheet={worksheet} />
          ) : (
            <Shortcuts managed={!!board} />
          )}
        </section>
      </div>
    </main>
  )
}

const display = [
  ['numbers', 'Line numbers'],
  ['wrap', 'Word wrap'],
  ['highlight', 'Highlight current line'],
  ['guides', 'Indent guides'],
  ['whitespace', 'Show whitespace'],
  ['minimap', 'Minimap'],
] as const
const typing = [
  ['pair', 'Bracket pairing'],
  ['match', 'Highlight matching brackets'],
  ['unicode', 'Unicode abbreviations'],
  ['hover', 'Hover information'],
  ['ligatures', 'Font ligatures'],
] as const

function EditorSettings({
  worksheet: { session, v },
}: {
  worksheet: Worksheet
}) {
  const [tab, setTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem('desk.editorSection')
      if (saved === 'Display' || saved === 'Typing') return saved
    } catch {}
    return 'Worksheets'
  })
  const select = (name: string) => {
    setTab(name)
    try {
      sessionStorage.setItem('desk.editorSection', name)
    } catch {}
  }
  const e = v.settings.editor
  const change = (patch: Partial<Options>) =>
    session.current?.configure({ ...v.settings, editor: { ...e, ...patch } })
  const editable = !!v.board?.writer
  const custom = e.starter === 'Custom'
  return (
    <>
      <div className="seg prefTabs" role="group" aria-label="Editor settings">
        {['Worksheets', 'Display', 'Typing'].map((t) => (
          <button
            className="ui"
            key={t}
            aria-pressed={tab === t}
            onClick={() => select(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Worksheets' ? (
        <>
          {v.board ? (
            <>
              <Field
                name="New worksheet"
                note="Applies only to future worksheets."
              >
                <select
                  aria-label="Preamble"
                  disabled={!editable}
                  value={e.starter}
                  onChange={(ev) =>
                    change({ starter: starters[ev.target.selectedIndex] })
                  }
                >
                  {starters.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </Field>
              <label htmlFor="preamble" className="prefLabel">
                Worksheet preamble
              </label>
              <textarea
                id="preamble"
                rows={5}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                readOnly={!custom || !editable}
                maxLength={maxPreamble}
                placeholder={
                  custom ? 'Enter Lean source here' : 'A blank worksheet'
                }
                onKeyDown={(ev) => {
                  if (
                    (ev.ctrlKey || ev.metaKey) &&
                    ev.key.toLowerCase() === 's'
                  ) {
                    ev.preventDefault()
                    if (editable) void session.current?.retrySettings()
                  }
                }}
                value={startingText(e)}
                onChange={(ev) => change({ custom: ev.target.value })}
              />
              <div className="prefHint">
                <p>
                  {custom && e.custom.length >= maxPreamble
                    ? 'Preamble length limit reached. Check the end of the text.'
                    : custom
                      ? 'Lean checks this text when you open a new worksheet. Only use code you trust.'
                      : 'Choose Custom to enter your own starting text.'}
                </p>
                {editable && !e.custom && (
                  <button
                    className="ui tool"
                    onClick={() =>
                      change({
                        starter: 'Custom',
                        custom: 'variable {X Y : Type}\n\n',
                      })
                    }
                  >
                    <I n="code" />
                    Try example
                  </button>
                )}
              </div>
              {e.starter === 'Mathlib' && v.mathlib !== 'ready' && (
                <p className="alarm">
                  Mathlib is unavailable. New worksheets will keep the import
                  and report an error until Mathlib is ready.
                </p>
              )}
            </>
          ) : (
            <p className="prefNote">
              New worksheet templates require the PostgreSQL Playground.
            </p>
          )}
          <Field name="Indentation">
            <select
              aria-label="Indentation"
              value={e.indent}
              onChange={(ev) =>
                change({ indent: ev.target.value === '4' ? 4 : 2 })
              }
            >
              <option value="2">2 spaces</option>
              <option value="4">4 spaces</option>
            </select>
          </Field>
          <Face
            label="Line spacing"
            options={spacing}
            value={e.spacing}
            change={(spacing) => change({ spacing })}
          />
        </>
      ) : (
        <>
          {(tab === 'Display' ? display : typing).map(([key, label]) => (
            <Toggle
              key={key}
              label={label}
              value={e[key]}
              change={() => change({ [key]: !e[key] })}
              note={
                key === 'ligatures'
                  ? 'Requires a typeface with coding ligatures.'
                  : key === 'unicode'
                    ? 'Expand Lean abbreviations with Tab or Space.'
                    : undefined
              }
            />
          ))}
        </>
      )}
    </>
  )
}

function Storage({ worksheet: { v, session } }: { worksheet: Worksheet }) {
  const board = v.board
  if (!board)
    return (
      <p className="prefNote">
        Trash and shared settings require the PostgreSQL Playground.
      </p>
    )
  const days = v.settings.storage.days
  function retention(
    key: 'daily' | 'weekly',
    name: string,
    options: readonly number[],
  ) {
    return (
      <Field name={name}>
        <select
          disabled={!board?.writer}
          aria-label={name}
          value={v.settings.storage[key]}
          onChange={(e) =>
            session.current?.configure({
              ...v.settings,
              storage: { ...v.settings.storage, [key]: Number(e.target.value) },
            })
          }
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {n || 'None'}
            </option>
          ))}
        </select>
      </Field>
    )
  }
  return (
    <>
      <div className="prefDatabase">
        <I n="book" />
        <div>
          <strong>PostgreSQL</strong>
          <p>
            Playground · {board.tabs.length} open · {board.trash.length} in
            Trash
          </p>
        </div>
      </div>
      <h3>Trash</h3>
      <Field
        name="Keep closed worksheets"
        note="Applies when you close an edited worksheet."
      >
        <select
          disabled={!board.writer}
          aria-label="Retention"
          value={days}
          onChange={(ev) =>
            session.current?.configure({
              ...v.settings,
              storage: {
                ...v.settings.storage,
                days: retentionDays[ev.target.selectedIndex],
              },
            })
          }
        >
          {retentionDays.map((n) => (
            <option value={n} key={n}>
              {n} {n === 1 ? 'day' : 'days'}
            </option>
          ))}
        </select>
      </Field>
      <p className="prefNote">
        Worksheets already in Trash keep their expiry dates. Untouched
        worksheets are discarded immediately, even when they contain a preamble.
      </p>
      <p className="prefNote">
        Use Trash in the header to restore a worksheet. Session history stays in
        this browser tab.
      </p>
      <h3>Local backups</h3>
      <p className="prefNote">
        Once per day of use when data changes. Older weeks keep one copy each.
        Manual and recovery copies stay until you remove them.
      </p>
      {retention('daily', 'Daily copies', dailyChoices)}
      {retention('weekly', 'Weekly copies', weeklyChoices)}
      <Archives session={session.current!} view={v} />
    </>
  )
}

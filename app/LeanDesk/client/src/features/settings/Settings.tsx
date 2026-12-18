import { useState, useLayoutEffect, useEffect, type ReactNode } from 'react'
import { I, Seal, Wave } from '../../components/art'
import { usePref } from '../../hooks/usePref'
import { palette, type Ed } from '../editor/editor'
import './settings.css'

const schemes = ['Jade', 'Azure', 'Sienna', 'Iris']
const modes = ['Light', 'Dark', 'System']
const books = ['Lora', 'Georgia', 'Inter']
const monos = ['DM Mono', 'Consolas', 'System mono']
const bookFonts = [
  'Book,Georgia,serif',
  'Georgia,serif',
  'Interface,Arial,sans-serif',
]
const codeFonts = [
  'Source,Consolas,monospace',
  'Consolas,monospace',
  'ui-monospace,monospace',
]
function useChoice(key: string, choices: string[]) {
  const [value, set] = usePref(key, choices[0])
  return [choices.includes(value) ? value : choices[0], set] as const
}
function useSize(key: string, initial: number) {
  const [value, set] = usePref(key, String(initial))
  const n = Number(value)
  return [
    Number.isInteger(n) && n >= 12 && n <= 28 ? n : initial,
    (v: number) => set(String(v)),
  ] as const
}
export function useAppearance(editor: Ed | undefined) {
  const [mode, setMode] = useChoice('mode', modes)
  const [color, setColor] = useChoice('palette', schemes)
  const [book, setBook] = useChoice('proofFont', books)
  const [mono, setMono] = useChoice('codeFont', monos)
  const [proofSize, setProofSize] = useSize('proofSize', 19)
  const [codeSize, setCodeSize] = useSize('codeSize', 16)
  const [focus, setFocus] = usePref('focus', 'off')
  const [art, setArt] = usePref('ornament', 'on')
  const [night, setNight] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const focused = focus === 'on',
    ornament = art !== 'off'
  const dark = mode === 'Dark' || (mode === 'System' && night)
  useEffect(() => {
    const q = matchMedia('(prefers-color-scheme: dark)')
    const change = () => setNight(q.matches)
    q.addEventListener('change', change)
    return () => q.removeEventListener('change', change)
  }, [])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.dataset.palette = color
    palette(dark)
  }, [dark, color])
  useLayoutEffect(() => {
    const style = document.documentElement.style
    style.setProperty('--proof', bookFonts[books.indexOf(book)])
    style.setProperty('--proof-size', proofSize + 'px')
    style.setProperty('--code', codeFonts[monos.indexOf(mono)])
    style.setProperty('--code-size', codeSize + 'px')
  }, [book, proofSize, mono, codeSize])
  useLayoutEffect(() => {
    if (!editor) return
    const apply = () => {
      const small = innerWidth <= 640
      const size = Math.max(
        12,
        codeSize - (small ? 3 : innerWidth <= 940 ? 1 : 0),
      )
      editor.updateOptions({
        fontFamily: codeFonts[monos.indexOf(mono)],
        fontSize: size,
        lineHeight: Math.round(size * (innerHeight <= 800 ? 1.66 : 1.8)),
        lineNumbersMinChars: small ? 3 : 4,
        lineDecorationsWidth: small ? 11 : 20,
        padding: { top: focused || innerHeight <= 800 ? 15 : 22, bottom: 20 },
      })
    }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [editor, mono, codeSize, focused])
  return {
    mode,
    setMode,
    color,
    setColor,
    dark,
    book,
    setBook,
    mono,
    setMono,
    proofSize,
    setProofSize,
    codeSize,
    setCodeSize,
    focused,
    ornament,
    toggleFocus: () => setFocus(focused ? 'off' : 'on'),
    toggleArt: () => setArt(ornament ? 'off' : 'on'),
    reset: () => {
      setMode('Light')
      setColor('Jade')
      setBook(books[0])
      setMono(monos[0])
      setCodeSize(16)
      setProofSize(19)
      setArt('on')
      setFocus('off')
    },
  }
}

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
function Face({
  label,
  options,
  value,
  change,
}: {
  label: string
  options: string[]
  value: string
  change: (v: string) => void
}) {
  return (
    <Field name={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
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

export const settingsSections = ['Appearance', 'Shortcuts'] as const
export type SettingsSection = (typeof settingsSections)[number]

export function Settings({
  page,
  select,
  a,
  managed,
}: {
  a: ReturnType<typeof useAppearance>
  managed: boolean
  page: SettingsSection
  select: (page: SettingsSection) => void
}) {
  return (
    <main className="settings">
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
                <I n={i ? 'keys' : 'palette'} />
                {n}
              </button>
            ))}
          </nav>
          {a.ornament && <Seal />}
        </aside>
        <section className="prefsPanel">
          <div className="row spread">
            <h2>{page}</h2>
            {page === 'Appearance' && (
              <button className="ui tool" onClick={a.reset}>
                <I n="restart" />
                Reset
              </button>
            )}
          </div>
          {page === 'Appearance' ? (
            <>
              <h3>Color scheme</h3>
              <div className="schemes">
                {schemes.map((n, i) => (
                  <button
                    key={n}
                    className="ui"
                    aria-pressed={n === a.color}
                    onClick={() => a.setColor(n)}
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
                      onClick={() => a.setMode(m)}
                    >
                      <I n={['sun', 'moon', 'monitor'][i]} />
                      {m}
                    </button>
                  ))}
                </div>
              </Field>
              <Toggle
                label="Focus mode"
                note="Make more room for the editor and Infoview."
                value={a.focused}
                change={a.toggleFocus}
              />
              <Toggle
                label="Mathematical ornament"
                value={a.ornament}
                change={a.toggleArt}
              />
              <Face
                label="Proof typeface"
                options={books}
                value={a.book}
                change={a.setBook}
              />
              <Size
                label="Proof size"
                value={a.proofSize}
                change={a.setProofSize}
              />
              <Face
                label="Editor typeface"
                options={monos}
                value={a.mono}
                change={a.setMono}
              />
              <Size
                label="Editor size"
                value={a.codeSize}
                change={a.setCodeSize}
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
          ) : (
            <Shortcuts managed={managed} />
          )}
        </section>
      </div>
    </main>
  )
}

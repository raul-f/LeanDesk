import { useEffect, useLayoutEffect, useState } from 'react'
import { books, monos, type SettingsData } from '@leandesk/shared'
import { setPreference } from '../../services/preferences'
import { usePref } from '../../hooks/usePref'
import { applyEditorOptions, palette } from '../editor/editor'
import type { useWorksheet } from '../playground/useWorksheet'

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
type Appearance = SettingsData['appearance']
type Worksheet = ReturnType<typeof useWorksheet>

export function useAppearance({ v, session }: Worksheet) {
  const editor = session.current?.ed
  const options = v.settings.editor
  const {
    mode,
    palette: color,
    proofFont: book,
    codeFont: mono,
    proofSize,
    codeSize,
    ornament,
  } = v.settings.appearance
  useLayoutEffect(() => {
    if (editor)
      setPreference('preview', JSON.stringify({ palette: color, mode }))
  }, [editor, color, mode])
  const change = (patch: Partial<Appearance>) =>
    session.current?.configure({
      ...v.settings,
      appearance: { ...v.settings.appearance, ...patch },
    })
  const [focus, setFocus] = usePref('focus', 'off')
  const [night, setNight] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const focused = focus === 'on'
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
    const apply = () => applyEditorOptions(editor, options)
    apply()
    const listener = editor.onDidChangeModel(apply)
    return () => listener.dispose()
  }, [editor, options])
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
        lineHeight: Math.round(
          size *
            (options.spacing === 'Compact'
              ? 1.45
              : options.spacing === 'Relaxed'
                ? 2.05
                : innerHeight <= 800
                  ? 1.66
                  : 1.8),
        ),
        lineNumbersMinChars: small ? 3 : 4,
        lineDecorationsWidth: small ? 11 : 20,
        padding: { top: focused || innerHeight <= 800 ? 15 : 22, bottom: 20 },
      })
    }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [editor, mono, codeSize, focused, options.spacing])
  return {
    mode,
    color,
    dark,
    book,
    mono,
    proofSize,
    codeSize,
    focused,
    ornament,
    change,
    toggleFocus: () => setFocus(focused ? 'off' : 'on'),
  }
}

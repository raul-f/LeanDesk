import { inLiteral } from './literals'
import { editorColor } from './color'
import type { Msg, SettingsData } from '@leandesk/shared'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
import * as m from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController.js'
import 'monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution.js'
import 'monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching.js'
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js'
import 'monaco-editor/esm/vs/editor/contrib/comment/browser/comment.js'
import 'monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js'
import symbols from '@leanprover/unicode-input/dist/abbreviations.json'

Object.assign(window, {
  MonacoEnvironment: { getWorker: () => new EditorWorker() },
})
m.languages.register({ id: 'lean4' })
m.languages.setLanguageConfiguration('lean4', {
  comments: { lineComment: '--', blockComment: ['/-', '-/'] },
  brackets: [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
    ['⟨', '⟩'],
  ],
})
m.languages.setMonarchTokensProvider('lean4', {
  tokenizer: {
    root: [
      [/--.*/, 'comment'],
      [/\/-/, 'comment', '@block'],
      [/"([^"\\]|\\.)*"/, 'string'],
      [
        /\b(theorem|lemma|example|by|import|open|variable|def|axiom|inductive|structure|where|if|then|else|fun|match|with|let|in|section|namespace|end|private|noncomputable)\b/,
        'keyword',
      ],
      [
        /\b(rw|rfl|exact|simp|apply|intro|constructor|have|refine|show|obtain|cases|induction|unfold|assumption|abel|trivial|ext|calc|rcases|omega)\b/,
        'tactic',
      ],
      [/\b(sorry|admit)\b/, 'invalid'],
      [/[A-Z]\w*/, 'type'],
      [/#\w+|h[₀-₉0-9]*\b|\w+_\w+/, 'name'],
      [/[→↔←∀∃λ∧∨⊢]|:=/, 'tactic'],
      [/\w+/, 'identifier'],
    ],
    block: [
      [/\/-/, 'comment', '@push'],
      [/-\//, 'comment', '@pop'],
      [/./, 'comment'],
    ],
  },
})
const disabledAbbreviations = new WeakSet<m.editor.ITextModel>()
const table: Record<string, string> = symbols
const keys = Object.keys(table)
function abbreviation(model: m.editor.ITextModel, p: m.Position) {
  if (disabledAbbreviations.has(model)) return
  const prefix = model.getLineContent(p.lineNumber).slice(0, p.column - 1)
  const a = prefix.match(/\\([^\s\\]*)$/u)
  if (!a) return
  const start = new m.Position(p.lineNumber, p.column - a[0].length)
  if (
    inLiteral(
      model.getValueInRange(new m.Range(1, 1, start.lineNumber, start.column)),
    )
  )
    return
  return {
    key: a[1],
    range: m.Range.fromPositions(start, p),
  }
}
m.languages.registerCompletionItemProvider('lean4', {
  triggerCharacters: ['\\'],
  provideCompletionItems(model, pos) {
    const a = abbreviation(model, pos)
    if (!a) return { suggestions: [] }
    return {
      suggestions: keys
        .filter((k) => k.startsWith(a.key))
        .sort((x, y) => x.length - y.length)
        .map((k) => {
          const text = table[k]
          return {
            label: '\\' + k + '   ' + text.replace('$CURSOR', ''),
            kind: m.languages.CompletionItemKind.Text,
            range: a.range,
            sortText: String(k.length).padStart(3, '0') + k,
            insertText: text.replace('$CURSOR', '$0'),
            insertTextRules: text.includes('$CURSOR')
              ? m.languages.CompletionItemInsertTextRule.InsertAsSnippet
              : undefined,
          }
        }),
    }
  },
})
export function palette(dark: boolean) {
  const css = getComputedStyle(document.documentElement)
  const c = (k: string) => editorColor(css.getPropertyValue('--' + k))
  const name = 'folio' + (dark ? 'night' : 'day')
  m.editor.defineTheme(name, {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: Object.entries({
      comment: 'soft',
      type: 'rust',
      name: 'blue',
      tactic: 'accent',
      keyword: 'violet',
      identifier: 'ink',
    }).map(([token, key]) => ({ token, foreground: c(key).slice(1) })),
    colors: {
      ...Object.fromEntries(
        Array.from({ length: 6 }, (_, i) => [
          'editorBracketHighlight.foreground' + (i + 1),
          c('ink'),
        ]),
      ),
      'editor.background': c('card'),
      'editor.foreground': c('ink'),
      'editorLineNumber.foreground': c('gutter'),
      'editorLineNumber.activeForeground': c('accent'),
      'editor.lineHighlightBackground': c('tint'),
      'editor.lineHighlightBorder': '#00000000',
      'editorCursor.foreground': c('accent'),
      'editor.selectionBackground': c('strong'),
      'editorHoverWidget.background': c('card'),
      'editorHoverWidget.foreground': c('ink'),
      'editorHoverWidget.border': c('line'),
      'editorHoverWidget.statusBarBackground': c('sub'),
      'textLink.foreground': c('accent'),
      'editorWidget.background': c('card'),
      'editorWidget.foreground': c('ink'),
      'editorWidget.border': c('line'),
      'editorWidget.resizeBorder': c('line'),
      'widget.border': c('line'),
      focusBorder: c('accent'),
      'input.background': c('sub'),
      'input.border': c('line'),
      'input.foreground': c('ink'),
      'input.placeholderForeground': c('soft'),
      'inputOption.activeForeground': c('accent'),
      'inputOption.activeBorder': c('accent'),
      'inputOption.activeBackground': c('tint'),
      'inputOption.hoverBackground': c('tint'),
      'toolbar.hoverBackground': c('tint'),
      'editor.findMatchBackground': c('strong'),
      'editor.findMatchBorder': c('accent'),
      'editor.rangeHighlightBackground': c('tint') + 'b0',
      'editor.findMatchHighlightBackground': c('strong') + '90',
    },
  })
  m.editor.setTheme(name)
}
export type Ed = m.editor.IStandaloneCodeEditor
export function mark(ed: Ed, msgs: Msg[]) {
  m.editor.setModelMarkers(
    ed.getModel()!,
    'lean',
    msgs.map(({ message, range: { start: a, end: b }, severity: s }) => ({
      message,
      severity:
        s === 1
          ? m.MarkerSeverity.Error
          : s === 2
            ? m.MarkerSeverity.Warning
            : m.MarkerSeverity.Info,
      startLineNumber: a.line + 1,
      startColumn: a.character + 1,
      endLineNumber: b.line + 1,
      endColumn: b.character + 1,
    })),
  )
}
export function modelFor(value: string) {
  const model = m.editor.createModel(value, 'lean4')
  model.setEOL(m.editor.EndOfLineSequence.LF)
  model.updateOptions({ tabSize: 2, insertSpaces: true })
  return model
}
export function create(el: HTMLElement, value: string, save: () => void) {
  const ed = m.editor.create(el, {
    model: modelFor(value),
    ariaLabel: 'Lean worksheet',
    fontFamily: 'Source, Consolas, monospace',
    fontSize: 16,
    lineHeight: 29,
    tabSize: 2,
    insertSpaces: true,
    automaticLayout: true,
    wordWrap: 'on',
    wrappingIndent: 'indent',
    minimap: { enabled: false },
    renderLineHighlight: 'all',
    lineNumbersMinChars: 4,
    lineDecorationsWidth: 20,
    scrollBeyondLastLine: false,
    glyphMargin: false,
    folding: false,
    overviewRulerLanes: 0,
    hideCursorInOverviewRuler: true,
    padding: { top: 19, bottom: 20 },
    hover: { enabled: true, delay: 350, sticky: true },
    quickSuggestions: false,
    wordBasedSuggestions: 'off',
    bracketPairColorization: { enabled: false },
    guides: { indentation: false },
    unicodeHighlight: {
      ambiguousCharacters: false,
      invisibleCharacters: true,
      nonBasicASCII: false,
    },
    fixedOverflowWidgets: true,
  })

  ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, save)
  // Dispatch slash by its actual character, including layouts where slash is
  // on IntlRo or requires Shift. Capture before Monaco's US-keycode lookup
  // so the built-in action runs exactly once. Leave other shortcuts alone.
  const lineComment = (event: KeyboardEvent) => {
    if (
      event.key !== '/' ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.isComposing ||
      !ed.hasTextFocus()
    )
      return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) ed.trigger('keyboard', 'editor.action.commentLine', {})
  }
  el.addEventListener('keydown', lineComment, true)
  ed.onDidDispose(() => el.removeEventListener('keydown', lineComment, true))
  // Monaco provides a different Linux binding for block comments.
  // Keep Shift+Alt+A consistent on all desktops.
  ed.addCommand(m.KeyMod.Shift | m.KeyMod.Alt | m.KeyCode.KeyA, () =>
    ed.trigger('keyboard', 'editor.action.blockComment', {}),
  )
  ed.onKeyDown((e) => {
    if (e.keyCode !== m.KeyCode.Tab && e.keyCode !== m.KeyCode.Space) return
    if (e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return
    if (ed.getOption(m.editor.EditorOption.readOnly)) return
    const a = abbreviation(ed.getModel()!, ed.getPosition()!)
    if (!a || !Object.hasOwn(table, a.key)) return
    e.preventDefault()
    e.stopPropagation()
    const raw = table[a.key],
      part = raw.split('$CURSOR')
    const text =
      part.join('') +
      (e.keyCode === m.KeyCode.Space && part.length === 1 ? ' ' : '')
    ed.trigger('unicode', 'hideSuggestWidget', {})
    ed.executeEdits('unicode', [{ range: a.range, text }])
    ed.setPosition({
      lineNumber: a.range.startLineNumber,
      column: a.range.startColumn + (part.length === 1 ? text : part[0]).length,
    })
  })
  document.fonts.ready.then(() => m.editor.remeasureFonts())
  return ed
}

// Apply options in place: recreating a model would lose that worksheet's undo stack.
export function applyEditorOptions(ed: Ed, options: SettingsData['editor']) {
  const model = ed.getModel()
  if (model) {
    model.updateOptions({
      tabSize: options.indent,
      indentSize: options.indent,
      insertSpaces: true,
    })
    if (options.unicode) disabledAbbreviations.delete(model)
    else disabledAbbreviations.add(model)
  }
  ed.updateOptions({
    detectIndentation: false,
    tabSize: options.indent,
    insertSpaces: true,
    lineNumbers: options.numbers ? 'on' : 'off',
    wordWrap: options.wrap ? 'on' : 'off',
    renderLineHighlight: options.highlight ? 'all' : 'none',
    guides: {
      indentation: options.guides,
      highlightActiveIndentation: options.guides,
    },
    renderWhitespace: options.whitespace ? 'all' : 'none',
    minimap: { enabled: options.minimap },
    autoClosingBrackets: options.pair ? 'always' : 'never',
    autoSurround: options.pair ? 'brackets' : 'never',
    matchBrackets: options.match ? 'always' : 'never',
    suggestOnTriggerCharacters: options.unicode,
    hover: { enabled: options.hover, delay: 350, sticky: true },
    fontLigatures: options.ligatures,
  })
}

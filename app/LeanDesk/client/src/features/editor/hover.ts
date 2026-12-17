import * as m from 'monaco-editor/esm/vs/editor/editor.api.js'
import { api } from '../../services/api'
import type { Ed } from './editor'

// The editor is shared with diagnostics. A cancelled or missing hover must
// leave markers, cursor, goal queries and the worksheet's connection alone.
export function attachHover(
  ed: Ed,
  current: () => { token: string; signal: AbortSignal },
) {
  const provider = m.languages.registerHoverProvider('lean4', {
    async provideHover(model, position, cancellation) {
      const { token, signal } = current()
      if (
        ed.getModel() !== model ||
        !token ||
        signal.aborted ||
        cancellation.isCancellationRequested
      )
        return
      const version = model.getVersionId()
      const controller = new AbortController()
      const cancelled = cancellation.onCancellationRequested(() =>
        controller.abort(),
      )
      const request = AbortSignal.any([controller.signal, signal])
      try {
        const result = await api(
          'hover',
          {
            token,
            line: position.lineNumber - 1,
            character: position.column - 1,
          },
          request,
        )
        if (
          !result ||
          request.aborted ||
          token !== current().token ||
          model.isDisposed() ||
          version !== model.getVersionId()
        )
          return
        const { contents, range } = result
        if (!contents.value.trim()) return
        // Lean supplies fenced signatures followed by Markdown documentation.
        // Do not grant command links, HTML or embedded images any privileges.
        const value =
          contents.kind === 'markdown'
            ? contents.value.replace(
                /```[\s\S]*?```|`[^`\n]*`|!\[/g,
                (match) => (match === '![' ? '\\![' : match),
              )
            : contents.value.replace(/[\\`*_{}\[\]()#+.!<>|-]/g, '\\$&')
        return {
          range:
            range &&
            new m.Range(
              range.start.line + 1,
              range.start.character + 1,
              range.end.line + 1,
              range.end.character + 1,
            ),
          contents: [{ value, isTrusted: false, supportHtml: false }],
        }
      } catch {
        // Hover is optional. A later pointer movement can try again.
        return
      } finally {
        cancelled.dispose()
      }
    },
  })
  ed.onDidDispose(() => provider.dispose())
}

import type { Board, Revision, SaveKind } from '@leandesk/shared'

// Only session snapshots for this Playground are disposable. In particular
// never remove a localStorage emergency draft belonging to an older writer.
export function pruneHistory(workspace: string, board: Board) {
  const prefix = 'desk.history.' + workspace + '.'
  const live = new Set(
    [...board.tabs, ...board.trash].map(
      (t) => prefix + t.id + (board.historyKey ? '.' + board.historyKey : ''),
    ),
  )
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix) && !live.has(key))
        sessionStorage.removeItem(key)
  } catch {
    /* The per-document service reports storage problems. */
  }
}

type Snapshot = Revision & { text: string }

// The service only receives replaced, acknowledged versions. A history
// failure must never restart a database write that already succeeded.
export function tabHistory(id: string) {
  const key = 'desk.history.' + id
  let rows: Snapshot[] = []
  let error = ''
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    if (
      !Array.isArray(stored) ||
      !stored.every(
        (row) =>
          typeof row?.text === 'string' &&
          typeof row.name === 'string' &&
          Number.isSafeInteger(row.time) &&
          Number.isSafeInteger(row.bytes),
      )
    )
      throw Error()
    rows = stored
  } catch {
    error = 'Earlier session history could not be read.'
  }
  return {
    get warning() {
      return error
    },
    record(text: string, kind: SaveKind) {
      const now = Date.now()
      if (kind === 'auto' && rows.length && now - rows[0].time < 10000) return
      const item = {
        text,
        name: crypto.randomUUID(),
        time: now,
        bytes: new TextEncoder().encode(text).length,
      }
      rows.unshift(item)
      let size = 0
      const end = rows.findIndex(
        (row, i) => i >= 30 || (size += row.text.length) > 1500000,
      )
      if (end > 0) rows.length = end
      try {
        sessionStorage.setItem(key, JSON.stringify(rows))
        error = ''
      } catch {
        error = 'History is in memory only. Refreshing may lose earlier copies.'
      }
    },
    async list() {
      return rows.map(({ name, time, bytes }) => ({ name, time, bytes }))
    },
    async revision(name: string) {
      const row = rows.find((r) => r.name === name)
      if (!row) throw Error('Revision unavailable. Reopen History.')
      return { text: row.text }
    },
  }
}

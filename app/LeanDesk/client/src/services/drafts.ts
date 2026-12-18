export type Draft = { key: string; text: string; base: string; time: number }

// One slot per writer. A restored preview may belong to another live tab.
export function openDrafts(
  workspace: string,
  saved: string | undefined,
  warn: () => void,
  readOnly = false,
) {
  const prefix = 'desk.draft.' + workspace + '.'
  const own = prefix + crypto.randomUUID()
  const drafts: Draft[] = []
  function read(key: string): Draft | undefined {
    const value = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      typeof value?.text === 'string' &&
      typeof value.base === 'string' &&
      Number.isFinite(value.time)
    )
      return { key, text: value.text, base: value.base, time: value.time }
    if (value !== null) warn()
  }
  try {
    for (const key of readOnly ? [] : Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      try {
        const draft = read(key)
        if (!draft) continue
        if (draft.text === saved) localStorage.removeItem(key)
        else drafts.push(draft)
      } catch {
        // Keep damaged entries and continue to other recoverable copies.
        warn()
      }
    }
  } catch {
    warn()
  }
  drafts.sort((a, b) => b.time - a.time)
  function forget(draft: Draft) {
    const index = drafts.indexOf(draft)
    if (index < 0) return
    const current = read(draft.key)
    if (
      current &&
      current.time === draft.time &&
      current.base === draft.base &&
      current.text === draft.text
    )
      localStorage.removeItem(draft.key)
    drafts.splice(index, 1)
  }
  function stash(base: string, text?: string) {
    try {
      if (text === undefined) localStorage.removeItem(own)
      else
        localStorage.setItem(
          own,
          JSON.stringify({ base, text, time: Date.now() }),
        )
    } catch {
      warn()
    }
  }
  return { drafts, forget, stash }
}

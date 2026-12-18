// Best-effort local preferences. Drafts have their own error reporting.
export function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem('desk.' + key) || fallback
  } catch {
    return fallback
  }
}

export function setPreference(key: string, value: string) {
  try {
    localStorage.setItem('desk.' + key, value)
  } catch {}
}

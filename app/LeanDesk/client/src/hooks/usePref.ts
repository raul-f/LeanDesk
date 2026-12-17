import { useState } from 'react'
export function preference(k: string, fallback: string) {
  try {
    return localStorage.getItem('desk.' + k) || fallback
  } catch {
    return fallback
  }
}
export function usePref(key: string, def: string) {
  const [v, set] = useState(() => preference(key, def))
  return [
    v,
    (x: string) => {
      set(x)
      try {
        localStorage.setItem('desk.' + key, x)
      } catch {}
    },
  ] as const
}

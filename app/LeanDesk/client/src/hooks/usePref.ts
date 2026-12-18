import { useState } from 'react'
import { preference, setPreference } from '../services/preferences'

export function usePref(key: string, fallback: string) {
  const [value, setValue] = useState(() => preference(key, fallback))
  return [
    value,
    (next: string) => {
      setValue(next)
      setPreference(key, next)
    },
  ] as const
}

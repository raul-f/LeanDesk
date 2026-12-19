import {
  appearanceSchema,
  defaults,
  settingsSchema,
  type SavedSettings,
  type SettingsData,
} from '@leandesk/shared'
import { explain } from './api'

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

// Import only display choices from Alpha 5. A new database must never pick up
// executable source from browser storage.
export function localSettings(): SettingsData {
  const appearance = { ...defaults.appearance }
  for (const key of Object.keys(appearance) as (keyof typeof appearance)[]) {
    const fallback =
      key === 'infoview' && preference('layout', 'Goal') === 'History'
        ? 'Trace'
        : String(appearance[key])
    const raw = preference(key, fallback)
    const value =
      key === 'ornament'
        ? raw !== 'off'
        : typeof appearance[key] === 'number'
          ? Number(raw)
          : raw
    const field = appearanceSchema.shape[key].safeParse(value)
    if (field.success) Object.assign(appearance, { [key]: field.data })
  }
  let editor = defaults.editor
  try {
    const parsed = settingsSchema.shape.editor.safeParse(
      JSON.parse(preference('editor', 'null')),
    )
    if (parsed.success) editor = parsed.data
  } catch {}
  return { ...defaults, appearance, editor }
}

// Use the last displayed colors only until the saved settings arrive.
export function openingSettings(): SettingsData {
  const settings = localSettings()
  try {
    const hint = JSON.parse(preference('preview', 'null'))
    const palette = appearanceSchema.shape.palette.safeParse(hint?.palette)
    const mode = appearanceSchema.shape.mode.safeParse(hint?.mode)
    if (palette.success) settings.appearance.palette = palette.data
    if (mode.success) settings.appearance.mode = mode.data
  } catch {}
  return settings
}

export function saveLocal(value: SettingsData) {
  for (const [key, v] of Object.entries(value.appearance))
    setPreference(key, typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v))
  setPreference('editor', JSON.stringify(value.editor))
}

export type PreferenceView = {
  settings: SettingsData
  settingsPending: boolean
  settingsError: string
}

// Keep the exact unacknowledged request for safe retry. New input supersedes
// queued changes, never an in-flight or possibly committed request.
export function preferenceQueue(
  initial: SavedSettings,
  write: (payload: SavedSettings) => Promise<SavedSettings>,
  emit: (patch: Partial<PreferenceView>) => void,
) {
  let saved = initial,
    desired = initial.value,
    attempt: SavedSettings | undefined
  let active: Promise<boolean> | undefined,
    timer: ReturnType<typeof setTimeout> | undefined
  let closed = false
  const dirty = () => !!attempt || desired !== saved.value
  async function drain() {
    try {
      while (!closed && dirty()) {
        attempt ??= { version: saved.version, value: desired }
        const ack = await write(attempt)
        if (closed) return false
        saved = { version: ack.version, value: attempt.value }
        attempt = undefined
      }
      if (!closed) emit({ settingsPending: false, settingsError: '' })
      return !closed
    } catch (e) {
      if (!closed) emit({ settingsPending: false, settingsError: explain(e) })
      return false
    }
  }
  function flush(): Promise<boolean> {
    clearTimeout(timer)
    if (closed) return Promise.resolve(false)
    if (!dirty()) return Promise.resolve(true)
    emit({ settingsPending: true, settingsError: '' })
    return (active ??= drain().finally(() => {
      active = undefined
    }))
  }
  return {
    dirty,
    flush,
    update(value: SettingsData) {
      if (closed) return
      desired = value
      emit({ settings: value, settingsPending: true, settingsError: '' })
      clearTimeout(timer)
      if (value.editor.custom !== saved.value.editor.custom)
        timer = setTimeout(flush, 300)
      else void flush()
    },
    dispose() {
      closed = true
      clearTimeout(timer)
    },
  }
}

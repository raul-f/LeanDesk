import { expect, it, vi } from 'vitest'
import {
  defaults,
  maxPreamble,
  requests,
  settingsSchema,
  startingText,
  type SavedSettings,
} from '@leandesk/shared'
import {
  preferenceQueue,
  localSettings,
  openingSettings,
} from '../../client/src/services/preferences'

it('validates each category, excludes device state and preserves source verbatim', () => {
  const auth = { client: crypto.randomUUID(), generation: '1' }
  const valid = (value: unknown) =>
    requests.preferences.safeParse({ auth, version: 1, value }).success
  expect(valid(defaults)).toBe(true)
  for (const days of [1, 3, 7, 14, 30, 60, 90])
    expect(valid({ ...defaults, storage: { days } })).toBe(true)
  for (const days of [0, 2, 91, '7'])
    expect(valid({ ...defaults, storage: { days } })).toBe(false)
  for (const patch of [
    { split: 55 },
    { focus: true },
    { palette: 'Other' },
    { codeSize: 11 },
    { proofSize: 29 },
    { mode: 'Auto' },
  ])
    expect(
      valid({ ...defaults, appearance: { ...defaults.appearance, ...patch } }),
    ).toBe(false)
  for (const patch of [
    { wrap: 1 },
    { indent: 3 },
    { custom: '\r' },
    { custom: '\0' },
    { custom: '\udfff' },
    { custom: 'a'.repeat(maxPreamble + 1) },
  ])
    expect(
      valid({ ...defaults, editor: { ...defaults.editor, ...patch } }),
    ).toBe(false)
  expect(startingText(defaults.editor)).toBe('')
  expect(startingText({ ...defaults.editor, starter: 'Mathlib' })).toBe(
    'import Mathlib\n\n',
  )
  const custom = '-- ∀\n  '
  expect(startingText({ ...defaults.editor, starter: 'Custom', custom })).toBe(
    custom,
  )
})

it('imports valid Alpha 5 appearance keys independently', () => {
  const prefs = new Map([
    ['desk.mode', 'Dark'],
    ['desk.proofSize', '70'],
    ['desk.ornament', 'off'],
    ['desk.infoview', 'Trace'],
    ['desk.format', 'Plain'],
    ['desk.palette', 'Iris'],
  ])
  vi.stubGlobal('localStorage', { getItem: (key: string) => prefs.get(key) })
  try {
    prefs.set(
      'desk.preview',
      JSON.stringify({ mode: 'Light', palette: 'Azure', proofSize: 30 }),
    )
    expect(openingSettings().appearance).toMatchObject({
      mode: 'Light',
      palette: 'Azure',
      proofSize: 19,
    })
    prefs.set('desk.preview', 'unreadable')
    expect(openingSettings().appearance.palette).toBe('Iris')
    prefs.set(
      'desk.preview',
      JSON.stringify({ mode: 'Light', palette: 'Azure' }),
    )
    const data = settingsSchema.parse(localSettings())
    expect(data.appearance).toMatchObject({
      mode: 'Dark',
      proofSize: 19,
      ornament: false,
      infoview: 'Trace',
      format: 'Plain',
      palette: 'Iris',
    })
  } finally {
    vi.unstubAllGlobals()
  }
})

it('coalesces rapid edits and retries the identical unknown outcome before a new version', async () => {
  const initial = { version: 2, value: defaults }
  const held = Promise.withResolvers<SavedSettings>()
  const write = vi
    .fn(async (s: SavedSettings) => ({ ...s, version: s.version + 1 }))
    .mockReturnValueOnce(held.promise)
  const emit = vi.fn()
  const q = preferenceQueue(initial, write, emit)
  const a = { ...defaults, storage: { ...defaults.storage, days: 14 as const } }
  const b = { ...defaults, storage: { ...defaults.storage, days: 30 as const } }
  q.update(a)
  q.update(defaults)
  q.update(b)
  expect(write).toHaveBeenCalledTimes(1)
  held.reject(Error('Lost reply'))
  expect(await q.flush()).toBe(false)
  expect(q.dirty()).toBe(true)
  expect(await q.flush()).toBe(true)
  expect(write.mock.calls.map(([x]) => x)).toEqual([
    { version: 2, value: a },
    { version: 2, value: a },
    { version: 3, value: b },
  ])
  expect(q.dirty()).toBe(false)
  expect(emit).toHaveBeenLastCalledWith({
    settingsPending: false,
    settingsError: '',
  })
})

it('never sends pending preamble changes after losing ownership', async () => {
  vi.useFakeTimers()
  try {
    const send = vi.fn()
    const q = preferenceQueue({ version: 0, value: defaults }, send, vi.fn())
    q.update({
      ...defaults,
      editor: { ...defaults.editor, custom: '-- unfinished' },
    })
    q.dispose()
    await vi.runAllTimersAsync()
    expect(send).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

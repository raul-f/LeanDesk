import { Conflict, RequestError } from '../../client/src/services/api'
import { afterEach, expect, it, vi } from 'vitest'
import { tabHistory } from '../../client/src/services/tabHistory'
import {
  openDocument,
  type SaveState,
} from '../../client/src/services/document'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function storage() {
  const rows = new Map<string, string>()
  const store = {
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, text: string) => {
      rows.set(key, text)
    },
    removeItem: (key: string) => rows.delete(key),
  }
  vi.stubGlobal('sessionStorage', store)
  return store
}

it('samples automatic copies and keeps explicit checkpoints per document', async () => {
  storage()
  vi.useFakeTimers()
  const h = tabHistory('alpha')
  h.record('first', 'auto')
  h.record('skip', 'auto')
  h.record('manual', 'manual')
  vi.advanceTimersByTime(10000)
  h.record('last', 'auto')
  const refresh = tabHistory('alpha')
  const rows = await refresh.list()
  expect(
    await Promise.all(
      rows.map(async (r) => (await refresh.revision(r.name)).text),
    ),
  ).toEqual(['last', 'manual', 'first'])
  expect(await tabHistory('beta').list()).toEqual([])
  for (let i = 0; i < 35; i++) refresh.record('x', 'manual')
  expect(await refresh.list()).toHaveLength(30)
  refresh.record('a'.repeat(900000), 'manual')
  refresh.record('b'.repeat(900000), 'manual')
  expect(await refresh.list()).toHaveLength(1)
})

it('a full tab store never replays an acknowledged database save', async () => {
  storage()
  vi.stubGlobal('localStorage', sessionStorage)
  vi.stubGlobal('window', { setTimeout })
  const state: Partial<SaveState> = {}
  const write = vi.fn().mockResolvedValue({ digest: '1' })
  const history = tabHistory('doc')
  const doc = openDocument(
    { workspace: 'doc', digest: '0', text: 'one', storage: 'postgres' },
    write,
    (patch) => Object.assign(state, patch),
    history,
  )
  vi.stubGlobal('sessionStorage', {
    setItem: () => {
      throw Error('quota')
    },
  })
  doc.edit('two')
  await doc.save('manual')
  expect(state.saved).toBe('Saved')
  expect(state.storageError).toMatch(/memory only/)
  expect(doc.base).toBe('1')
  expect(await history.list()).toHaveLength(1)
  expect(write).toHaveBeenCalledTimes(1)
  doc.dispose()
})

it('temporary edits retain a draft and never call the save endpoint', async () => {
  const store = storage()
  const set = vi.spyOn(store, 'setItem')
  vi.stubGlobal('localStorage', store)
  const state: Partial<SaveState> = {}
  const write = vi.fn()
  const doc = openDocument(
    { workspace: 'temp', digest: 'temp', text: '', storage: 'temporary' },
    write,
    (patch) => Object.assign(state, patch),
  )
  doc.edit('pending')
  await doc.save('manual')
  expect(state).toMatchObject({ saved: 'Temporary', dirty: true })
  expect(write).not.toHaveBeenCalled()
  expect(set).toHaveBeenCalledWith(
    expect.stringMatching(/^desk.draft.temp\./),
    expect.stringContaining('pending'),
  )
  doc.dispose()
})

it.each([
  ['failed before commit', false, 'C', 'manual'],
  ['committed without newer input', true, 'B', 'auto'],
  ['committed with autosave', true, 'C', 'auto'],
  ['committed with manual save', true, 'C', 'manual'],
  ['committed with restore', true, 'C', 'restore'],
  ['committed with undo', true, 'A', 'manual'],
] as const)('uncertain write: %s', async (_, committed, latest, kind) => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('window', { setTimeout })
  const state: Partial<SaveState> = {}
  const history = tabHistory('doc')
  const record = vi.spyOn(history, 'record')
  const response = Promise.withResolvers<{ digest: string }>()
  let revision = 0,
    disk = 'A'
  const write = vi.fn(
    async ({ text, base }: { text: string; base: string }) => {
      const first = write.mock.calls.length === 1
      if (first && !committed) return response.promise
      if (base === String(revision)) {
        disk = text
        revision++
      } else if (text !== disk || Number(base) + 1 !== revision)
        throw new Conflict('stale')
      return first ? response.promise : { digest: String(revision) }
    },
  )
  const doc = openDocument(
    { workspace: 'doc', digest: '0', text: 'A', storage: 'postgres' },
    write,
    (patch) => Object.assign(state, patch),
    history,
    true,
  )
  doc.edit('B')
  const pending = doc.save('manual')
  if (latest !== 'B') doc.edit(latest)
  if (kind !== 'auto') await doc.save(kind)
  response.reject(new TypeError('lost response'))
  await pending
  expect(state.dirty).toBe(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(write.mock.calls[1]).toEqual(write.mock.calls[0])
  expect(disk).toBe(latest)
  expect(revision).toBe(latest === 'B' ? 1 : 2)
  expect(doc.base).toBe(String(revision))
  expect(record.mock.calls).toEqual(
    latest === 'B'
      ? [['A', 'manual']]
      : [
          ['A', 'manual'],
          ['B', kind],
        ],
  )
  expect(state.saved).toBe('Saved')
  doc.dispose()
})

it('keeps an invalid or rejected buffer without retrying until corrected', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('window', { setTimeout })
  const state: Partial<SaveState> = {}
  const write = vi.fn().mockResolvedValue({ digest: '1' })
  const doc = openDocument(
    { workspace: 'doc', digest: '0', text: '', storage: 'postgres' },
    write,
    (patch) => Object.assign(state, patch),
  )
  // The pinned validator counts code points, including supplementary letters.
  const limit = '𝔸'.repeat(500_000) + 'a'.repeat(500_000)
  doc.edit(limit + 'a')
  await vi.advanceTimersByTimeAsync(15000)
  expect(write).not.toHaveBeenCalled()
  expect(doc.text.length).toBe(1_500_001)
  expect(state.storageError).toContain('1,000,000')
  doc.edit(limit)
  await vi.advanceTimersByTimeAsync(1500)
  expect(write).toHaveBeenCalledTimes(1)
  write.mockRejectedValueOnce(new RequestError('Rejected', 400))
  doc.edit('invalid')
  await vi.advanceTimersByTimeAsync(15000)
  expect(write).toHaveBeenCalledTimes(2)
  expect(state.dirty).toBe(true)
  expect(doc.base).toBe('1')
  doc.edit('fixed')
  await vi.advanceTimersByTimeAsync(1500)
  expect(write).toHaveBeenCalledTimes(3)
  expect(state.saved).toBe('Saved')
  doc.dispose()
})

it('a lease rejection waits for renewal and preserves the latest edit', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('window', { setTimeout })
  const write = vi
    .fn()
    .mockRejectedValueOnce(new RequestError('Lease expired', 423))
    .mockResolvedValue({ digest: '1' })
  const doc = openDocument(
    { workspace: 'doc', digest: '0', text: 'A', storage: 'postgres' },
    write,
    vi.fn(),
  )
  doc.edit('B')
  await doc.save('manual')
  doc.edit('C')
  await vi.advanceTimersByTimeAsync(2500)
  expect(write).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenLastCalledWith({
    text: 'C',
    base: '0',
    kind: 'manual',
  })
  expect(doc.base).toBe('1')
  doc.dispose()
})

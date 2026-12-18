import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  openDocument,
  type SaveState,
} from '../../client/src/services/document'
import { openDrafts } from '../../client/src/services/drafts'
import type { Input } from '@leandesk/shared'

const key = 'desk.draft.one.previous'
const draft = { text: 'recover me', time: 40, base: 'a' }
let data: Record<string, string>
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setTimeout })
  data = {}
  vi.stubGlobal(
    'localStorage',
    Object.assign(data, {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, value: string) => {
        data[k] = value
      },
      removeItem: (k: string) => {
        delete data[k]
      },
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function open(workspace = 'one') {
  const state: Partial<SaveState> = {}
  const write = vi
    .fn<(body: Input<'save'>) => Promise<{ digest: string }>>()
    .mockResolvedValue({ digest: 'b' })
  const doc = openDocument(
    { workspace, text: 'original', digest: 'a' },
    write,
    (patch) => Object.assign(state, patch),
  )
  return { doc, state, write }
}

it('isolates save queues and recovery keys even for identical contents', async () => {
  const a = open()
  const b = open('two')
  const pending = Promise.withResolvers<{ digest: string }>()
  a.write.mockReturnValueOnce(pending.promise)
  a.doc.edit('same')
  b.doc.edit('same')
  await vi.advanceTimersByTimeAsync(1500)
  expect(a.state.dirty).toBe(true)
  expect(b.state.saved).toBe('Saved')
  expect(Object.keys(data).filter((k) => k.startsWith('desk.draft.'))).toEqual([
    expect.stringMatching(/^desk\.draft\.one\./),
  ])
  pending.resolve({ digest: 'c' })
  await vi.advanceTimersByTimeAsync(1)
  expect(a.doc.base).toBe('c')
  expect(b.doc.base).toBe('b')
})

it('never reports a late save as successful after a conflict', async () => {
  const { doc, write, state } = open()
  const pending = Promise.withResolvers<{ digest: string }>()
  write.mockReturnValueOnce(pending.promise)
  doc.edit('local')
  const saved = doc.save('manual')
  doc.conflict(new Error('Workspace changed.'))
  pending.resolve({ digest: 'late' })
  await saved
  expect(state).toMatchObject({
    saved: 'Saving paused',
    conflict: true,
    dirty: true,
  })
  expect(doc.base).toBe('a')
  expect(openDrafts('one', 'original', vi.fn()).drafts[0]?.text).toBe('local')
})

it('keeps a newer draft from the same writer when an older preview is restored', async () => {
  data[key] = JSON.stringify(draft)
  const { doc, state, write } = open()
  const newer = JSON.stringify({
    ...draft,
    text: 'same millisecond, different source',
  })
  data[key] = newer
  doc.edit(draft.text)
  await doc.restore(doc.drafts[0])
  expect(write).toHaveBeenCalledWith({
    kind: 'restore',
    base: 'a',
    text: draft.text,
  })
  expect(data[key]).toBe(newer)
  expect(state.recovery).toBe(0)
})

it('continues past malformed recovery entries and leaves other workspaces alone', () => {
  data[key + '-broken'] = '{'
  data['desk.draft.two.other'] = JSON.stringify(draft)
  data[key] = JSON.stringify(draft)
  const { doc, state } = open()
  expect(doc.drafts).toEqual([{ ...draft, key }])
  expect(state.storageError).toContain('Browser recovery')
  expect(data[key + '-broken']).toBe('{')
  expect(data['desk.draft.two.other']).toBeTruthy()
})

it('retains the recovery copy if a save fails after disposal', async () => {
  const { doc, write } = open()
  const pending = Promise.withResolvers<{ digest: string }>()
  write.mockReturnValueOnce(pending.promise)
  doc.edit('pending')
  const saved = doc.save()
  doc.dispose()
  pending.reject(new TypeError('offline'))
  await saved
  await vi.advanceTimersByTimeAsync(3000)
  expect(write).toHaveBeenCalledTimes(1)
  expect(openDrafts('one', 'original', vi.fn()).drafts[0]?.text).toBe('pending')
})

it('allows a save when browser storage is unavailable, retaining the warning', async () => {
  vi.stubGlobal('localStorage', undefined)
  const { doc, state } = open()
  doc.edit('new')
  await doc.save()
  expect(state.saved).toBe('Saved')
  expect(state.storageError).toContain('Browser recovery')
})

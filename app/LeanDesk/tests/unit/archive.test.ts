import { expect, it, vi } from 'vitest'
import { pack, unpack } from '../../server/src/storage/zip'
import { prune } from '../../server/src/storage/backups'
import { pruneHistory, tabHistory } from '../../client/src/services/tabHistory'
import { type Board } from '@leandesk/shared'

it('keeps the daily and weekly tiers, never pruning other files', () => {
  const names = Array.from(
    { length: 28 },
    (_, i) =>
      'daily-2026-12-' +
      String(i + 1).padStart(2, '0') +
      '-' +
      'a'.repeat(64) +
      '.zip',
  )
  const preserved = ['manual.zip', 'before-upgrade.zip', 'daily-unrelated.zip']
  const remove = prune([...names, ...preserved], {
    daily: 7,
    weekly: 2,
    days: 7,
  })
  expect(remove.length).toBe(19)
  expect(remove.every((n) => names.includes(n))).toBe(true)
  expect(
    names.filter((n) => !remove.includes(n)).map((n) => n.slice(14, 16)),
  ).toEqual(['20', '21', '22', '23', '24', '25', '26', '27', '28'])
  expect(prune(names, { daily: 1, weekly: 0, days: 7 })).toEqual(
    names.slice(0, -1).reverse(),
  )
})
it('checks ZIP directory, sizes, file paths, CRC and entry limits', () => {
  const files = new Map(
    [
      'manifest.json',
      'checksums.json',
      'settings.json',
      'worksheets/0001.lean',
    ].map((name) => [name, Buffer.from('α')]),
  )
  const bytes = pack(files)
  expect(unpack(bytes)).toEqual(files)
  for (const offset of [
    0,
    6,
    14,
    18,
    22,
    30,
    bytes.length - 24,
    bytes.length - 1,
  ]) {
    const copy = Buffer.from(bytes)
    copy[offset] ^= 1
    expect(() => unpack(copy)).toThrow()
  }
  files.set('../secret', Buffer.from('test'))
  expect(() => unpack(pack(files))).toThrow()
  files.delete('../secret')
  files.set('worksheets/0002.lean', Buffer.alloc(4194305))
  expect(() => pack(files)).toThrow()
})
it('retains history on close and refresh, removing only unreachable session snapshots', async () => {
  const data: Record<string, string> = {}
  const storage = {
    getItem: (k: string) => data[k],
    setItem: (k: string, v: string) => (data[k] = v),
    removeItem: (k: string) => delete data[k],
  }
  vi.stubGlobal('sessionStorage', Object.assign(data, storage))
  try {
    const history = tabHistory('space.one')
    history.record('first', 'manual')
    history.record('second', 'manual')
    tabHistory('space.two').record('closed', 'manual')
    tabHistory('elsewhere.one').record('other', 'manual')
    const board = { tabs: [{ id: 'one' }], trash: [{ id: 'two' }] } as Board
    pruneHistory('space', board)
    expect(await tabHistory('space.one').list()).toHaveLength(2)
    expect(await tabHistory('space.two').list()).toHaveLength(1)
    pruneHistory('space', { ...board, trash: [] })
    expect(await tabHistory('space.two').list()).toHaveLength(0)
    expect(await tabHistory('elsewhere.one').list()).toHaveLength(1)
  } finally {
    vi.unstubAllGlobals()
  }
})

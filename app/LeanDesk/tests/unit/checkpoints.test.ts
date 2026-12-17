import { expect, test } from 'vitest'
import { checkpoints } from '../../client/src/features/history/checkpoints'

test('checkpoints keep drafts, five-minute boundaries and the oldest saved copy', () => {
  const items = [
    { time: 10, draft: {} },
    { time: 9, draft: {} },
    ...[600000, 599999, 300001, 300000, 290000, 280000].map((time) => ({
      time,
    })),
  ]
  expect(checkpoints(items)).toEqual([
    items[0],
    items[1],
    items[2],
    items[5],
    items[7],
  ])
  expect(items).toHaveLength(8)
})
test('an empty or short history does not duplicate the earliest save', () => {
  expect(checkpoints([])).toEqual([])
  const items = [{ time: 2 }, { time: 1 }]
  expect(checkpoints(items)).toEqual(items)
  expect(checkpoints(items.slice(1))).toEqual([items[1]])
})

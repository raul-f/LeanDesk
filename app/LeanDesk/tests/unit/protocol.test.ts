import { describe, expect, it } from 'vitest'
import { parseResponse, requests, responses, worksheet } from '@leandesk/shared'

describe('shared HTTP contract', () => {
  it('has a reply schema for every endpoint', () => {
    expect(Object.keys(requests).sort()).toEqual(Object.keys(responses).sort())
  })
  it('allows absent hover results and validates Lean markup', () => {
    expect(parseResponse('hover', null)).toBeNull()
    const contents = { kind: 'markdown', value: 'α : Type' }
    expect(parseResponse('hover', { contents })).toEqual({ contents })
    expect(() =>
      parseResponse('hover', { contents: { kind: 'html', value: '<hr>' } }),
    ).toThrow()
  })
  it('keeps outside-proof and closed-goal responses distinct', () => {
    expect(parseResponse('goal', { goals: null }).goals).toBeNull()
    expect(parseResponse('goal', { goals: [] }).goals).toEqual([])
    expect(() => parseResponse('goal', { messages: [] })).toThrow(
      'Unexpected reply',
    )
  })
  it('accepts a Unicode worksheet and rejects invalid encodings and oversized edits', () => {
    expect(
      worksheet.parse('example : ∀ P : Prop, P → P := by intro P h; exact h'),
    ).toContain('∀')
    for (const text of ['\0', '\r', '\ud800', 'x'.repeat(1000001)])
      expect(worksheet.safeParse(text).success).toBe(false)
  })
  it('requires a base for writes and rejects extraneous paths', () => {
    for (const payload of [
      { text: 'bad' },
      { base: 'id', text: 'ok', kind: 'overwrite' },
      { base: 'id', text: 'ok', path: 'other.lean' },
    ])
      expect(requests.save.safeParse(payload).success).toBe(false)
  })
  it('requires nonnegative integer cursor positions and a document token', () => {
    for (const args of [
      { line: -1, character: 0, token: 't' },
      { line: 1, character: 1.1, token: 't' },
      { line: 1, character: 2 },
    ])
      expect(requests.goal.safeParse(args).success).toBe(false)
  })
  it('preserves Lean diagnostic metadata', () => {
    const p = { line: 0, character: 1 }
    const d = {
      range: { start: p, end: p },
      message: 'Warning',
      severity: 2,
      code: 'test',
    }
    expect(parseResponse('diagnostics', { messages: [d] }).messages[0]).toEqual(
      d,
    )
  })
})

it('accepts only known workspace environments and no client-supplied project paths', () => {
  const text = 'example : True := by trivial'
  for (const environment of ['core', 'mathlib']) {
    expect(requests.sync.safeParse({ text, environment }).success).toBe(true)
  }
  for (const body of [
    { text, environment: 'custom' },
    { text, root: '../other' },
    { text, environment: 'mathlib', path: 'env' },
  ]) {
    expect(requests.sync.safeParse(body).success).toBe(false)
  }
})

it('validates managed actions, immutable identities and decimal generations', () => {
  const id = crypto.randomUUID()
  const auth = { client: crypto.randomUUID(), generation: '8' }
  const valid = (action: unknown) =>
    requests.change.safeParse({ auth, revision: '3', action }).success
  expect(valid({ type: 'rename', id, title: 'α → β' })).toBe(true)
  for (const action of [
    { type: 'move', id, position: -1 },
    { type: 'pin', id, pinned: 'no' },
    { type: 'rename', id, title: '    ' },
    { type: 'rename', id, title: 'bad\nname' },
    { type: 'close', id },
    { type: 'new', id },
    { type: 'duplicate', id, text: '\r' },
    { type: 'select', id: 'Worksheet 1' },
  ])
    expect(valid(action)).toBe(false)
  expect(
    requests.access.safeParse({ mode: 'take', client: auth.client }).success,
  ).toBe(false)
  expect(
    requests.access.safeParse({ mode: 'take', ...auth, generation: '01' })
      .success,
  ).toBe(false)
})

it('bounds the global limit and requires a real worksheet for suspension', () => {
  const auth = { generation: '1', client: crypto.randomUUID() }
  const valid = (action: unknown) =>
    requests.change.safeParse({ auth, revision: '1', action }).success
  for (const limit of [0, 1, 3, 8])
    expect(valid({ type: 'limit', limit })).toBe(true)
  for (const limit of [-1, 1.5, 9, '3'])
    expect(valid({ type: 'limit', limit })).toBe(false)
  expect(
    valid({ type: 'suspend', id: crypto.randomUUID(), suspended: true }),
  ).toBe(true)
  expect(valid({ type: 'suspend', id: 'Worksheet 1', suspended: true })).toBe(
    false,
  )
  expect(
    requests.sync.safeParse({ text: '', id: '../file', sequence: 1 }).success,
  ).toBe(false)
})

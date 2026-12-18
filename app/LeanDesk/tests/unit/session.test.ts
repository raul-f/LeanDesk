import { afterEach, expect, it, vi } from 'vitest'
import { start, initial } from '../../client/src/services/session'
import { Conflict } from '../../client/src/services/api'
import type { Input, Route } from '@leandesk/shared'

const { create, call } = vi.hoisted(() => ({ create: vi.fn(), call: vi.fn() }))
vi.mock('../../client/src/features/editor/editor', () => ({
  create,
  mark: vi.fn(),
}))
vi.mock('../../client/src/features/editor/hover', () => ({
  attachHover: vi.fn(),
}))
vi.mock('../../client/src/services/api', async (original) => ({
  ...(await original<typeof import('../../client/src/services/api')>()),
  api: call,
}))

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const opening = {
  workspace: 'test',
  text: 'original',
  digest: 'd0',
  engine: 'Lean',
  generation: 1,
  online: true,
  token: null,
  problem: '',
}
function worksheet(mathlib: 'ready' | 'missing' = 'missing') {
  vi.useFakeTimers()
  vi.stubGlobal('window', {
    setTimeout,
    setInterval,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
  const drafts = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    setItem: (key: string, value: string) => drafts.set(key, value),
    removeItem: (key: string) => drafts.delete(key),
  })
  let text = opening.text,
    view = initial
  let save!: () => void, change!: () => void
  create.mockImplementation((_el, _text, onSave) => {
    save = onSave
    return {
      getPosition: () => ({ lineNumber: 1, column: 1 }),
      getValue: () => text,
      getModel: () => ({ dispose: vi.fn() }),
      focus: vi.fn(),
      dispose: vi.fn(),
      onDidChangeModelContent: (cb: () => void) => {
        change = cb
      },
      onDidChangeCursorPosition: vi.fn(),
    }
  })
  const write = vi
    .fn<(body: Input<'save'>) => Promise<{ digest: string }>>()
    .mockResolvedValue({ digest: 'd1' })
  const restart = vi.fn().mockResolvedValue({ ok: true })
  const status = vi.fn().mockResolvedValue(opening)
  const goal = vi.fn().mockResolvedValue({ goals: ['current'] })
  let syncs = 0
  call.mockImplementation(async (route: Route, body) => {
    switch (route) {
      case 'sync':
        return { token: 'v' + ++syncs, generation: 1, engine: 'Lean' }
      case 'save':
        return write(body)
      case 'restart':
        return restart()
      case 'status':
        return status()
      case 'goal':
        return goal()
      case 'diagnostics':
        return { messages: [] }
      default:
        throw Error('Unexpected ' + route)
    }
  })
  const session = start({} as HTMLElement, { ...opening, mathlib }, (v) => {
    view = v
  })
  dispose = session.dispose
  return {
    selectEnvironment: session.selectEnvironment,
    restart: session.restart,
    restartReply: restart,
    write,
    status,
    goal,
    save,
    edit: (value: string) => {
      text = value
      change()
    },
    get view() {
      return view
    },
    drafts,
  }
}
let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('serializes saves and sends queued Ctrl+S with the acknowledged base', async () => {
  const w = worksheet()
  const first = Promise.withResolvers<{ digest: string }>()
  w.write.mockReturnValueOnce(first.promise).mockResolvedValue({ digest: 'd2' })
  w.edit('one')
  await tick(1500)
  w.edit('two')
  w.save()
  expect(w.write).toHaveBeenCalledTimes(1)
  expect([...w.drafts.values()][0]).toContain('two')
  first.resolve({ digest: 'd1' })
  await tick(2)
  expect(w.write).toHaveBeenNthCalledWith(2, {
    base: 'd1',
    text: 'two',
    kind: 'manual',
  })
  expect(w.view.saved).toBe('Saved')
  expect(w.drafts.size).toBe(0)
})
it('preserves explicit intent on retry and stops on a conflict without losing the draft', async () => {
  const w = worksheet()
  w.write
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new Conflict('Disk changed.'))
  w.edit('local')
  w.save()
  await tick(799)
  expect(w.write).toHaveBeenCalledTimes(1)
  expect(w.view.storageError).toContain('Retrying save.')
  await tick(1)
  expect(w.write).toHaveBeenLastCalledWith({
    text: 'local',
    base: 'd0',
    kind: 'manual',
  })
  expect(w.view.conflict).toBe(true)
  w.edit('newer')
  await tick(15000)
  expect(w.write).toHaveBeenCalledTimes(2)
  expect([...w.drafts.values()][0]).toContain('newer')
})
it('rejects a late goal from an obsolete document even if its transport ignores abort', async () => {
  const w = worksheet()
  const old = Promise.withResolvers<{ goals: string[] }>()
  w.goal.mockReturnValueOnce(old.promise)
  await tick(5)
  w.edit('revision')
  await tick(180)
  expect(w.view.step?.token).toBe('v2')
  old.resolve({ goals: ['obsolete'] })
  await tick(1)
  expect(w.view.step?.goals).toEqual(['current'])
})
it('resynchronizes after a failed heartbeat and pauses for an external edit', async () => {
  const w = worksheet()
  w.status
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(opening)
    .mockResolvedValueOnce({ ...opening, digest: 'changed' })
  await tick(2201)
  expect(w.view.step).toBeUndefined()
  expect(w.view.problem).toContain('unavailable')
  await tick(2203)
  expect(w.view.step?.token).toBe('v2')
  expect(w.view.problem).toBe('')
  await tick(2200)
  expect(w.view.conflict).toBe(true)
  expect(w.write).not.toHaveBeenCalled()
})

it('switches the Lean environment without losing drafts or rescheduling a pending save', async () => {
  const w = worksheet('ready')
  await tick(10)
  w.edit('in progress')
  await tick(400)
  expect(w.view.step).toBeDefined()
  w.selectEnvironment('mathlib')
  expect(w.view.step).toBeUndefined()
  expect(w.view.dirty).toBe(true)
  await tick(5)
  expect(call).toHaveBeenCalledWith(
    'sync',
    { text: 'in progress', environment: 'mathlib' },
    expect.any(AbortSignal),
  )
  expect(w.write).not.toHaveBeenCalled()
  await tick(1100)
  expect(w.write).toHaveBeenCalledTimes(1)
  expect(w.write).toHaveBeenCalledWith({
    text: 'in progress',
    base: 'd0',
    kind: 'auto',
  })
  expect(w.view.saved).toBe('Saved')
})

it('keeps the save deadline across a restart and ignores stale restart failures', async () => {
  const w = worksheet()
  const reply = Promise.withResolvers<{ ok: boolean }>()
  w.restartReply.mockReturnValueOnce(reply.promise)
  w.edit('draft')
  await tick(200)
  const restarting = w.restart()
  w.edit('newer')
  await tick(180)
  expect(w.view.step?.goals).toEqual(['current'])
  reply.reject(new TypeError('stale restart'))
  await restarting
  expect(w.view.problem).toBe('')
  expect(w.view.step?.goals).toEqual(['current'])
  await tick(1319)
  expect(w.write).not.toHaveBeenCalled()
  await tick(1)
  expect(w.write).toHaveBeenCalledWith({
    text: 'newer',
    base: 'd0',
    kind: 'auto',
  })
})

it('restarts checking without losing a pending manual save', async () => {
  const w = worksheet()
  const pending = Promise.withResolvers<{ digest: string }>()
  w.write.mockReturnValueOnce(pending.promise)
  w.edit('pending')
  w.save()
  await w.restart()
  await tick(10)
  expect(w.view.step?.goals).toEqual(['current'])
  expect(w.view.dirty).toBe(true)
  expect(w.drafts.size).toBe(1)
  pending.resolve({ digest: 'ok' })
  await tick(10)
  expect(w.view.saved).toBe('Saved')
  expect(w.drafts.size).toBe(0)
  expect(w.write).toHaveBeenCalledTimes(1)
})

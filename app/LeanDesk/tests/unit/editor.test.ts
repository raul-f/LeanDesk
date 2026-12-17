import { expect, it, vi, afterEach } from 'vitest'
import { inLiteral } from '../../client/src/features/editor/literals'
import { splitGoal } from '../../client/src/features/infoview/goalText'
import { api } from '../../client/src/services/api'

it('protects incomplete literals, multiline strings and raw delimiters', () => {
  for (const text of [
    '#eval "a',
    "#check '",
    '#eval "a\\"b',
    '"one\ntwo',
    'r##"quote"#',
    's!"answer {x} ',
    '/- outer /- " -/ -/ "a',
  ]) {
    expect(inLiteral(text), text).toBe(true)
  }
})
it('still expands after literals, in comments and near primed names', () => {
  for (const text of [
    '-- x = "',
    '/- /- inner -/ "',
    '"done" ',
    "'\"' ",
    "'\\t' ",
    "x'' ",
    'r#"quote"xx"# ',
    '«a"» ',
    'foo -- "x\n  ',
  ]) {
    expect(inLiteral(text), text).toBe(false)
  }
})
it('separates leading case labels only, keeping multiline targets and unrecognized text', () => {
  expect(splitGoal('case succ\nn : Nat\nih : P n\n⊢ P\n  (n + 1)')).toEqual({
    branch: 'case succ',
    ctx: 'n : Nat\nih : P n',
    target: 'P\n  (n + 1)',
  })
  expect(splitGoal('case zero\n⊢ True')).toEqual({
    branch: 'case zero',
    ctx: '',
    target: 'True',
  })
  expect(splitGoal('⊢ True').branch).toBe('')
  expect(splitGoal('case unknown').target).toBeNull()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('explains client deadlines and keeps intentional cancellation separate', async () => {
  const deadline = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    init.signal!.throwIfAborted()
    deadline.abort(
      new DOMException('platform-specific timeout', 'TimeoutError'),
    )
    init.signal!.throwIfAborted()
  })
  await expect(api('save', { text: 'a', base: 'b' })).rejects.toThrow(
    'Save timed out',
  )
  const user = new AbortController()
  user.abort(new Error('cancelled'))
  vi.mocked(AbortSignal.timeout).mockReturnValue(new AbortController().signal)
  await expect(api('status', {}, user.signal)).rejects.toThrow('cancelled')
})

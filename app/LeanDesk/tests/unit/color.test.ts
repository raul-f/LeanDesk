import { it, expect } from 'vitest'
import { editorColor } from '../../client/src/features/editor/color'
it('normalizes minified CSS colors for Monaco', () => {
  expect(editorColor(' #fff ')).toBe('#ffffff')
  expect(editorColor('#0a38')).toBe('#00aa3388')
  expect(editorColor('#09695d')).toBe('#09695d')
})

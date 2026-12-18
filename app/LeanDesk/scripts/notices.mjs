import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const notices = [
  'react/LICENSE',
  'zod/LICENSE',
  'react-dom/LICENSE',
  'scheduler/LICENSE',
  'monaco-editor/LICENSE',
  'monaco-editor/ThirdPartyNotices.txt',
  '@leanprover/unicode-input/LICENSE',
]
const file = 'THIRD-PARTY.txt'
const text =
  notices
    .map((f) => f + '\n\n' + readFileSync('node_modules/' + f, 'utf8'))
    .join('\n\n') +
  '\nFonts and their licenses are embedded in client/src/styles/fonts.css.\n'

// Git may check this file out as CRLF even when dependency licenses use LF.
// Leave an equivalent checkout untouched so native builds keep Git clean.
const lf = (value) => value.replace(/\r\n/g, '\n')
if (!existsSync(file) || lf(readFileSync(file, 'utf8')) !== lf(text)) {
  writeFileSync(file, text)
}

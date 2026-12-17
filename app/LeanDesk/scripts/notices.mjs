import { readFileSync, writeFileSync } from 'node:fs'
const notices = [
  'react/LICENSE',
  'zod/LICENSE',
  'react-dom/LICENSE',
  'scheduler/LICENSE',
  'monaco-editor/LICENSE',
  'monaco-editor/ThirdPartyNotices.txt',
  '@leanprover/unicode-input/LICENSE',
]
writeFileSync(
  'THIRD-PARTY.txt',
  notices
    .map((f) => f + '\n\n' + readFileSync('node_modules/' + f, 'utf8'))
    .join('\n\n') +
    '\nFonts and their licenses are embedded in client/src/styles/fonts.css.\n',
)

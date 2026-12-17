import { build } from 'esbuild'
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: {
    app: 'src/main.tsx',
    'editor.worker':
      'node_modules/monaco-editor/esm/vs/editor/editor.worker.js',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2022',
  outdir: 'dist',
  loader: { '.ttf': 'file' },
  legalComments: 'eof',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const f of ['index.html', 'fonts.css', 'style.css'])
  copyFileSync('src/' + f, 'dist/' + f)
const notices = [
  'react/LICENSE',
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
    '\nFonts and their licenses are embedded in src/fonts.css and dist/fonts.css.\n',
)

import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { build, context } from 'esbuild'
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
const assets = ['index.html', 'fonts.css', 'style.css']
const options = {
  plugins: [
    {
      name: 'folio-assets',
      setup(b) {
        b.onStart(() => {
          for (const f of assets) copyFileSync('src/' + f, 'dist/' + f)
        })
        b.onLoad({ filter: /main\.tsx$/ }, ({ path }) => ({
          contents: readFileSync(path, 'utf8'),
          loader: 'tsx',
          watchFiles: assets.map((f) => resolve('src', f)),
        }))
        b.onEnd((result) => {
          if (!result.errors.length)
            console.log('Folio built. Refresh the page after saving your work.')
        })
      },
    },
  ],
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
}
export async function watchUI() {
  const ctx = await context(options)
  await ctx.rebuild()
  await ctx.watch()
  return ctx
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await build(options)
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

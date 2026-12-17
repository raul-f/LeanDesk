import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig({
  root,
  plugins: [react()],
  build: { target: 'es2022', assetsDir: '', chunkSizeWarningLimit: 3400 },
  server: {
    host: '127.0.0.1',
    cors: false,
    fs: {
      strict: true,
      allow: [
        root,
        fileURLToPath(new URL('../node_modules', import.meta.url)),
        fileURLToPath(new URL('../shared/src', import.meta.url)),
      ],
    },
  },
})

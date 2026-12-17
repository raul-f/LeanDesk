import { fileURLToPath } from 'node:url'
// src and dist are siblings. Keep the data directory stable across releases.
export const app = fileURLToPath(new URL('../../', import.meta.url))

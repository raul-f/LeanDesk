import { createHash } from 'node:crypto'
export const sha = (text: string | Buffer) =>
  createHash('sha256').update(text).digest('hex')

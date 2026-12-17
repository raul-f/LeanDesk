import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const here = fileURLToPath(new URL('.', import.meta.url))
export const examples = readdirSync(here)
  .filter((name) => /^\d\d-[A-Za-z]+\.lean$/.test(name))
  .sort()
  .map((name, i) => {
    const id = name.slice(0, 2)
    if (Number(id) !== i + 1)
      throw Error('Unexpected worksheet number in ' + name)
    const text = readFileSync(join(here, name), 'utf8').replace(/\r\n?/g, '\n')
    return { id, name, text }
  })
if (examples.length !== 20) throw Error('Expected 20 numbered Lean worksheets.')
export const tour = examples
  .slice(0, 16)
  .map((item) => item.text)
  .join('\n')

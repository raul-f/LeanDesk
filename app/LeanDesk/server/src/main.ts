import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { launch } from './index'

// The production integration test imports the same bundle without opening
// the default worksheet. Node 22.12 predates import.meta.main.
export { makeDesk, serve } from './index'
export { openManaged } from './storage/managed'
if (
  process.argv[1] &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url
) {
  launch().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}

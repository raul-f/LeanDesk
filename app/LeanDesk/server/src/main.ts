import { launch } from './index'
launch().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})

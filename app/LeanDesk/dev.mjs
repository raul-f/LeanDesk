import { watchUI } from './build.mjs'
import { launch } from './server.mjs'
const ui = await watchUI()
for (const event of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.once(event, () => ui.dispose())
try {
  launch()
} catch (err) {
  await ui.dispose()
  throw err
}

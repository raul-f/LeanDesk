import { createServer } from 'vite'
import { launch } from '../server/src/index.ts'
import config from '../client/vite.config.ts'
await launch(async (server) => {
  const vite = await createServer({
    ...config,
    configFile: false,
    server: { ...config.server, middlewareMode: true, ws: { server } },
  })
  const close = () => void vite.close()
  server.once('close', close)
  server.once('error', close)
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, close)
  return (req, res) => vite.middlewares(req, res)
})

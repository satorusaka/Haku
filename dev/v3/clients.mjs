// Vite mode v3 mounts the Studio editor and Display routes without a live server proxy.
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { checkEnvironment, checkPorts } from './stack.mjs'
import { resolve } from 'node:path'

export async function startClients() {
  checkEnvironment(process.env)
  await checkPorts([46331, 46332])
  const clients = []
  const stop = () => Promise.all(clients.map(client => client.close()))
  try {
    for (const [app, port] of [['studio-web', 46331], ['display', 46332]]) {
      const root = fileURLToPath(new URL('../../apps/' + app + '/', import.meta.url))
      const client = await createServer({
        root, mode: 'v3', envDir: false, logLevel: 'warn',
        cacheDir: resolve(root, 'node_modules/.vite-v3'),
        server: { host: '127.0.0.1', port, strictPort: true, open: false },
      })
      clients.push(client)
      await client.listen()
      client.printUrls()
    }
    return stop
  } catch (error) {
    await stop()
    throw error
  }
}

if (import.meta.main) {
  const stop = await startClients()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}

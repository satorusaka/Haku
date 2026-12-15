// Motion playground: a local page for trying v3 motion by hand. Run `node dev/v3/motion-playground.mjs` and open the
// printed address. It serves the renderer from source with hot reload, so edits to motion code show on save. No server,
// database or Studio is involved; widgets change through buttons on the page.
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./playground/', import.meta.url))
const repo = fileURLToPath(new URL('../../', import.meta.url))
const port = Number(process.env.PORT ?? 46340)
const server = await createServer({
  configFile: false, envFile: false, root, logLevel: 'warn',
  server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [repo] } },
})
await server.listen()
console.log(`Motion playground: http://127.0.0.1:${port}/  (Ctrl-C to stop)`)

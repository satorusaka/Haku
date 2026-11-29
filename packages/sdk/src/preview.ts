// `haku-widget preview`: a local Vite page that renders every layout of a widget in every display
// style, with the shared renderer and the widget's preview data. Edits reload as you save.
import { fileURLToPath } from 'node:url'

export async function preview(entry: string, port: number) {
  const { createServer } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  const root = fileURLToPath(new URL('../preview/', import.meta.url))
  const id = 'virtual:haku-widget'
  const server = await createServer({
    root, configFile: false, logLevel: 'info',
    server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [root, entry, fileURLToPath(new URL('../../..', import.meta.url))] } },
    plugins: [react(), {
      name: 'haku-widget-entry',
      resolveId: source => source === id ? `\0${id}` : undefined,
      load: source => source === `\0${id}` ? `export { default } from ${JSON.stringify('/@fs' + entry)}` : undefined,
    }],
  })
  await server.listen()
  server.printUrls()
}

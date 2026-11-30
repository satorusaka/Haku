// `haku-widget preview`: a local Vite page that renders every layout of a widget in every display
// style, with the shared renderer and the widget's preview data. Edits reload as you save.
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { V2CapabilityDefinition } from '@haku/contracts'

/** Serves the preview. `dependencies` are capabilities from other extensions that the widgets use. */
export async function preview(entry: string, port: number, dependencies: V2CapabilityDefinition[] = []) {
  const { createServer } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  const root = fileURLToPath(new URL('../preview/', import.meta.url))
  const id = 'virtual:haku-widget'
  const capabilitiesId = 'virtual:haku-capabilities'
  const server = await createServer({
    root, configFile: false, logLevel: 'info',
    server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [root, dirname(entry), fileURLToPath(new URL('../../..', import.meta.url))] } },
    plugins: [react(), {
      name: 'haku-widget-entry',
      resolveId: source => source === id || source === capabilitiesId ? `\0${source}` : undefined,
      load: source => source === `\0${id}` ? `export { default } from ${JSON.stringify('/@fs' + entry)}`
        : source === `\0${capabilitiesId}` ? `export default ${JSON.stringify(dependencies)}` : undefined,
    }],
  })
  await server.listen()
  server.printUrls()
}

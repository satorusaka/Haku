// `cli.ts preview`: a local Vite page that draws every layout of a v3 widget from its own preview (doc 30, HAK-279).
// It renders the author's trusted local source, or a built JSON package, with the shared renderer. Edits reload.
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { V3Registry } from '@haku/contracts/v3'

/** Serve the preview on loopback. `extension` holds the capabilities from `--registry` beyond the standard ones. */
export async function previewServer(entry: string, port: number, extension: V3Registry = {}) {
  const { createServer } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  const root = fileURLToPath(new URL('../../preview-v3/', import.meta.url))
  const widgetId = 'virtual:haku-widget-v3'
  const registryId = 'virtual:haku-registry-v3'
  const server = await createServer({
    root, configFile: false, logLevel: 'info',
    server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [root, dirname(entry), fileURLToPath(new URL('../../../..', import.meta.url))] } },
    plugins: [react(), {
      name: 'haku-widget-v3-entry',
      resolveId: source => source === widgetId || source === registryId ? `\0${source}` : undefined,
      // A source module and a built JSON package both have the widget as their default export.
      load: source => source === `\0${widgetId}` ? `export { default } from ${JSON.stringify('/@fs' + entry)}`
        : source === `\0${registryId}` ? `export default ${JSON.stringify(extension)}` : undefined,
    }],
  })
  await server.listen()
  server.printUrls()
  return server
}

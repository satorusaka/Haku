import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { pageOf, widgetPageOf, type Extension } from './src/extension-entry.ts'

const file = (name: string) => fileURLToPath(new URL('./' + name, import.meta.url))
const pages = ['index', 'widgets', 'widget', 'extensions', 'extension', 'changelog', '404']

/** Serves the pages at their real addresses in development, as the build and the Worker do online. */
const addresses: Plugin = {
  name: 'addresses',
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url!.split('?')[0]!,
        [, kind, name] = /^\/(widgets|extensions)\/([a-z0-9.-]+)$/.exec(path) ?? []
      if (pages.includes(path.slice(1))) request.url = path + '.html'
      if (!name) return next()
      let page: string | undefined
      if (kind === 'widgets') {
        const { widgets } = JSON.parse(readFileSync(file('src/generated/builtins.json'), 'utf8')),
          widget = widgets['haku.' + name]
        if (widget) page = widgetPageOf(readFileSync(file('widget.html'), 'utf8'), name, widget.title)
      } else {
        const extensions: Extension[] = JSON.parse(readFileSync(file('src/generated/extensions.json'), 'utf8')),
          extension = extensions.find(({ slug }) => slug === name)
        if (extension) page = pageOf(readFileSync(file('extension.html'), 'utf8'), extension)
      }
      if (!page) return next()
      response.setHeader('Content-Type', 'text/html')
      response.end(await server.transformIndexHtml(path, page))
    })
  },
}

export default defineConfig(({ isSsrBuild }) => ({
  // Each page is its own file, so an address without one is not found in development too.
  appType: 'mpa',
  plugins: [react(), tailwindcss(), addresses],
  // `@/` is Studio's source, as in Studio: its controls are used as they are and import each other this way.
  resolve: { alias: { '@': fileURLToPath(new URL('../studio-web/src', import.meta.url)) } },
  // The prerendering build runs once in Node, so it takes everything with it, and none of the pictures.
  ssr: { noExternal: true },
  build: isSsrBuild
    ? { copyPublicDir: false }
    : {
        license: { fileName: 'LIBRARY_LICENSES.md' },
        chunkSizeWarningLimit: 3000,
        rolldownOptions: { input: pages.map(name => file(name + '.html')) },
      },
}))

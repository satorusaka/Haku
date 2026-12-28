import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const page = (name: string) => fileURLToPath(new URL(`./${name}.html`, import.meta.url))

export default defineConfig(({ isSsrBuild }) => ({
  // Each page is its own file, so an address without one is not found in development too.
  appType: 'mpa',
  plugins: [react(), tailwindcss()],
  // `@/` is Studio's source, as in Studio: its controls are used as they are and import each other this way.
  resolve: { alias: { '@': fileURLToPath(new URL('../studio-web/src', import.meta.url)) } },
  // The prerendering build runs once in Node, so it takes everything with it, and none of the pictures.
  ssr: { noExternal: true },
  build: isSsrBuild
    ? { copyPublicDir: false }
    : {
        license: { fileName: 'LIBRARY_LICENSES.md' },
        chunkSizeWarningLimit: 3000,
        rolldownOptions: { input: ['index', 'changelog', '404'].map(page) },
      },
}))

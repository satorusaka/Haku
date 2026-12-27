import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss()],
  // `@/` is Studio's source, as in Studio: its controls are used as they are and import each other this way.
  resolve: { alias: { '@': fileURLToPath(new URL('../studio-web/src', import.meta.url)) } },
  // The prerendering build runs once in Node, so it takes everything with it, and none of the pictures.
  ssr: { noExternal: true },
  build: isSsrBuild ? { copyPublicDir: false } : { license: { fileName: 'LIBRARY_LICENSES.md' }, chunkSizeWarningLimit: 3000 },
}))

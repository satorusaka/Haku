import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('../studio-web/src', import.meta.url)) } },
  build: { target: 'es2022', outDir: '/tmp/reel-dist', emptyOutDir: true, chunkSizeWarningLimit: 9000, rolldownOptions: { input: fileURLToPath(new URL('./reel.html', import.meta.url)) } },
})

import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Server v1 checks the exact HTTPS origin, so point the dev proxy at a running v1 server.
const devServer = process.env.HAKU_DEV_SERVER ?? 'https://127.0.0.1:8443'

export default defineConfig(({ mode }) => ({
  base: '/studio/',
  plugins: [react(), tailwindcss()],
  build: mode === 'visual' ? {
    outDir: 'dist-visual',
    rolldownOptions: { input: ['index.html', '__kit/preview.html'] },
  } : {},
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: Object.fromEntries(['/api', '/health'].map(path => [path, {
      target: devServer, changeOrigin: true, secure: false,
      headers: { origin: devServer },
    }])),
  },
}))

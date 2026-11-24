import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Server v1 checks the exact HTTPS origin, so point the dev proxy at a running v1 server.
const devServer = process.env.HAKU_DEV_SERVER ?? 'https://127.0.0.1:8443'

export default defineConfig(({ command, isPreview }) => ({
  // Built for /studio/ so cutover (HAK-85) is a swap of dist; dev runs at the root.
  base: command === 'build' || isPreview ? '/studio/' : '/',
  plugins: [react(), tailwindcss()],
  // Visual checks build a kit-enabled copy into a separate folder so it never mixes with dist.
  build: { outDir: process.env.HAKU_STUDIO_OUT_DIR ?? 'dist' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: Object.fromEntries(['/api', '/health'].map(path => [path, {
      target: devServer, changeOrigin: true, secure: false,
      headers: { origin: devServer },
    }])),
  },
}))

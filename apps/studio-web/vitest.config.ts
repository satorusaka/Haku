import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { iconCatalog } from './icon-catalog.plugin.ts'

export default defineConfig({
  plugins: [react(), iconCatalog()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}', 'vitest/**/*.spec.{ts,tsx}'],
    setupFiles: ['./vitest/setup.ts'],
  },
})

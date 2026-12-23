import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command, mode }) => ({
  server: mode === 'lab' ? { proxy: { '/api/lab/': 'http://127.0.0.1:46330' } } : {},
  base: command === 'build' ? '/display/' : '/',
  // The licences of every bundled library, next to THIRD_PARTY_NOTICES.md.
  build: { license: { fileName: 'LIBRARY_LICENSES.md' } },
  // What a paired screen reports as its app version on the display overview (HAK-412).
  define: { __HAKU_BUILD_VERSION__: JSON.stringify(process.env.HAKU_BUILD_VERSION ?? 'dev') },
  plugins: [react(), tailwindcss(), {
    name: 'haku-offline-display', apply: 'build', enforce: 'post',
    generateBundle(_options, bundle) {
      this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.md', source: readFileSync(new URL('../../THIRD_PARTY_NOTICES.md', import.meta.url)) })
      const assets = Object.keys(bundle).filter((name) => name.startsWith('assets/')).map((name) => `/display/${name}`)
      const prefix = 'haku-display-'
      const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8').replace('__HAKU_CACHE_PREFIX__', prefix)
      const version = createHash('sha256').update(source).update(JSON.stringify(assets)).digest('hex').slice(0, 16)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__HAKU_VERSION__', version).replace('/* HAKU_ASSETS */ []', JSON.stringify(assets)) })
    },
  }],
}))

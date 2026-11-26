import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/display/' : '/',
  define: { __VUE_OPTIONS_API__: true, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false },
  plugins: [react(), {
    name: 'haku-offline-display', apply: 'build', enforce: 'post',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter((name) => name.startsWith('assets/')).map((name) => `/display/${name}`)
      const prefix = (process.env.VITE_HAKU_REFERENCE_V1 === '1' || process.env.VITE_HAKU_REACT_DISPLAY === '1') ? 'haku-display-v1-' : 'haku-display-'
      const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8').replace('__HAKU_CACHE_PREFIX__', prefix)
      const version = createHash('sha256').update(source).update(JSON.stringify(assets)).digest('hex').slice(0, 16)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__HAKU_VERSION__', version).replace('/* HAKU_ASSETS */ []', JSON.stringify(assets)) })
    },
  }],
}))

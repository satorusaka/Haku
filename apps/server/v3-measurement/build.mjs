// Builds the trusted v3 measurement worker: the checked-out React renderer, its styles and the curated fonts
// embedded as data URLs, in one script. `npm run build` writes it to dist/ for the server image.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const productionEntry = fileURLToPath(new URL('entry.jsx', import.meta.url))
export const bundleDirectory = fileURLToPath(new URL('dist/', import.meta.url))

export async function buildMeasurementBundle(entry = productionEntry) {
  const { build } = await import('vite')
  const bundle = await build({
    configFile: false, envFile: false, logLevel: 'error',
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    // The smoke harness also hosts Vite dev clients in this process.
    oxc: { jsx: { development: false } },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry, formats: ['iife'], name: 'HakuMeasure' } },
  })
  const entries = [bundle].flat().flatMap(result => result.output)
  const css = entries.find(item => item.fileName.endsWith('.css'))?.source
  const js = entries.find(item => item.type === 'chunk')?.code
  if (!js || !css || !css.includes('data:font/')) throw Error('Missing measurement bundle or font data')
  return { css, js, rendererDigest: digest({ css, js }) }
}

if (import.meta.main) {
  const { css, js } = await buildMeasurementBundle()
  mkdirSync(bundleDirectory, { recursive: true })
  writeFileSync(bundleDirectory + 'measure.js', js)
  writeFileSync(bundleDirectory + 'measure.css', css)
}

// Builds the development lab's measurement worker: the checked-out React renderer, its styles and the curated fonts
// embedded as data URLs, in one script. The production server doesn't measure; see packages/sdk/src/widgets/fit.
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export async function buildMeasurementBundle(entry) {
  const { build } = await import('vite')
  const bundle = await build({
    configFile: false, envFile: false, logLevel: 'error',
    root: fileURLToPath(new URL('../../../../', import.meta.url)),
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

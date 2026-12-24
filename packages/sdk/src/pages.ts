// The browser pages the preview and the fit check draw widgets in: Haku's own renderer, styles and fonts in one script
// and one stylesheet. The compiled package ships them built; in the Haku repository they are built from source.
import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export type PageAssets = { js: string; css: string }
export const pageNames = ['fit', 'preview'] as const
export type PageName = typeof pageNames[number]

export async function pageAssets(name: PageName): Promise<PageAssets> {
  const script = new URL(`./pages/${name}.js`, import.meta.url)
  if (existsSync(script)) return { js: readFileSync(script, 'utf8'), css: readFileSync(new URL('./pages/page.css', import.meta.url), 'utf8') }
  return buildPage(name)
}

/**
 * Every icon a widget may name, as gzipped JSON for the preview page (HAK-623). The renderer bundles only the few Haku
 * draws itself, and a server sends each display the others it needs.
 */
export async function iconDrawings(): Promise<Buffer> {
  const file = new URL('./pages/icons.json.gz', import.meta.url)
  return existsSync(file) ? readFileSync(file) : buildIconDrawings()
}

/** The drawings from the checked-out Material Symbols package. */
export async function buildIconDrawings() {
  const { readIconCatalog } = await import('@haku/contracts/icon-catalog')
  return gzipSync(JSON.stringify(readIconCatalog().icons))
}

/** Builds a page, or another script by its path, from the checked-out renderer. */
export async function buildPage(name: PageName | (string & {})): Promise<PageAssets & { licenses: string }> {
  const { build } = await import('vite')
  const entry = isAbsolute(name) ? name : fileURLToPath(new URL(`../pages/${name === 'fit' ? 'fit.jsx' : 'preview.tsx'}`, import.meta.url))
  const bundle = await build({
    configFile: false, envFile: false, logLevel: 'error',
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    oxc: { jsx: { development: false } },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, license: { fileName: 'licenses.md' }, lib: { entry, formats: ['iife'], name: 'HakuPage' } },
  } as never) as unknown
  const entries = ([bundle].flat() as Array<{ output: Array<{ fileName: string; type: string; source?: string; code?: string }> }>).flatMap(result => result.output)
  const css = entries.find(item => item.fileName.endsWith('.css'))?.source
  const js = entries.find(item => item.type === 'chunk')?.code
  const licenses = entries.find(item => item.fileName === 'licenses.md')?.source
  if (!licenses) throw Error(`The ${name} page is missing the licences of its libraries.`)
  if (!js || !css || !css.includes('data:font/')) throw Error(`The ${name} page is missing its script, styles or fonts.`)
  return { js, css, licenses }
}

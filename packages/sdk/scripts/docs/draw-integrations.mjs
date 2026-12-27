// Draws the widgets on the pages about integrations: node packages/sdk/scripts/docs/draw-integrations.mjs [picture ...]
//
// The pictures come from each widget's own preview data. Extensions that live in their own repository are read from a
// folder with their checkouts: HAKU_EXTENSIONS, or the folder this repository is in.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { standardRegistry } from '@haku/contracts/widgets'
import { buildIconDrawings, buildPage } from '../../src/pages.ts'
import { boards } from './integration-boards.mjs'

const repository = fileURLToPath(new URL('../../../../', import.meta.url))
const checkouts = process.env.HAKU_EXTENSIONS ?? join(repository, '..')
const pictures = join(repository, 'apps/docs/content/use/integrations/pictures')
const json = path => JSON.parse(readFileSync(path, 'utf8'))

/** The widgets and capabilities of an extension, or Haku's own widgets. */
function load(extension) {
  if (!extension) return { widgets: json(join(repository, 'apps/server/src/v1/modules/widgets/builtins.json')), capabilities: {} }
  const release = [join(repository, extension, 'release'), join(checkouts, extension, 'release')].find(existsSync)
  if (!release) throw Error(`There is no checkout of ${extension} in ${checkouts}. Set HAKU_EXTENSIONS.`)
  const files = end => readdirSync(release).filter(name => name.endsWith(end)).map(name => json(join(release, name)))
  return { widgets: files('.widget.json'), capabilities: Object.fromEntries(files('.capability.json').map(file => [file.name, file])) }
}

/** Puts each widget in the first free place of a grid of 8 columns. */
function place(tiles) {
  const taken = new Set()
  return tiles.map(tile => {
    const [cols, rows] = tile.size.split('x').map(Number)
    for (let row = 0; ; row++) for (let col = 0; col + cols <= 8; col++) {
      const cells = Array.from({ length: cols * rows }, (_, index) => `${col + index % cols},${row + Math.floor(index / cols)}`)
      if (cells.some(cell => taken.has(cell))) continue
      for (const cell of cells) taken.add(cell)
      return { ...tile, col, row, cols, rows }
    }
  })
}

const only = process.argv.slice(2)
const [{ js, css }, icons, photo] = await Promise.all([
  buildPage(fileURLToPath(new URL('board.tsx', import.meta.url))), buildIconDrawings(), sharp(fileURLToPath(new URL('photo.webp', import.meta.url))).toBuffer(),
])
const browser = await chromium.launch(process.env.HAKU_FIT_BROWSER ? { executablePath: process.env.HAKU_FIT_BROWSER } : {})
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1000, height: 1200 } })
  page.on('pageerror', error => { throw error })
  await page.route('**/*', route => route.abort())
  await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"><div id="app"></div></body></html>')
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  await page.evaluate(icons => window.registerIcons(icons), JSON.parse(gunzipSync(icons)))
  await mkdir(pictures, { recursive: true })
  for (const [name, { extension, tiles, page: full }] of Object.entries(boards)) {
    if (only.length && !only.includes(name)) continue
    const { widgets, capabilities } = load(extension)
    const drawn = (full ? [{ ...full, size: 'page' }] : place(tiles.map(([key, size, settings]) => ({ key, size, settings })))).map(tile => {
      const manifest = widgets.find(({ key }) => key === tile.key || key.endsWith(`.${tile.key}`))
      if (!manifest) throw Error(`${name}: there is no widget ${tile.key}.`)
      return { ...tile, manifest }
    })
    for (const theme of ['light', 'dark']) {
      await page.evaluate(input => window.drawBoard(input), { tiles: drawn, registry: { ...standardRegistry, ...capabilities }, theme, picture: `data:image/webp;base64,${photo.toString('base64')}` })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(600)
      await writeFile(join(pictures, `${name}-${theme}.webp`), await sharp(await page.locator('#board').screenshot()).webp({ quality: 85 }).toBuffer())
    }
    console.log(name)
  }
} finally { await browser.close() }

// Draws the pictures of the guide's widgets with Haku's renderer: node packages/sdk/scripts/docs/draw.mjs [example ...]
//
// Each picture comes from the code printed under it, in light and dark. examples.json records what each one was drawn
// from, so a test can say when a picture is older than its code.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { buildIconDrawings, buildPage } from '../../src/pages.ts'
import { loadExamples, registry } from './check.mjs'
import { pictures } from './pages.mjs'

const only = process.argv.slice(2)
const examples = await loadExamples()
for (const { page, name, problems } of examples) for (const problem of problems) throw Error(`${page}, ${name}: ${JSON.stringify(problem)}`)
const index = await readFile(pictures + 'examples.json', 'utf8').then(JSON.parse, () => ({}))
const old = examples.filter(({ name, digest }) => only.length ? only.includes(name) : index[name]?.digest !== digest)

const [{ js, css }, icons, photo] = await Promise.all([
  buildPage(fileURLToPath(new URL('picture.tsx', import.meta.url))), buildIconDrawings(), readFile(new URL('photo.webp', import.meta.url)),
])
const browser = await chromium.launch(process.env.HAKU_FIT_BROWSER ? { executablePath: process.env.HAKU_FIT_BROWSER } : {})
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1000, height: 1000 } })
  page.on('pageerror', error => { throw error })
  await page.route('**/*', route => route.abort())
  await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"><div id="app"></div></body></html>')
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  await page.evaluate(icons => window.registerIcons(icons), JSON.parse(gunzipSync(icons)))
  await mkdir(pictures, { recursive: true })
  for (const { name, sizes, manifest, digest } of old) {
    let size
    for (const theme of ['light', 'dark']) {
      await page.evaluate(input => window.drawExample(input), { manifest, registry, sizes, theme, picture: `data:image/webp;base64,${photo.toString('base64')}` })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(600)
      const shot = await page.locator('#picture').screenshot({ omitBackground: true })
      const { width, height } = await sharp(shot).metadata()
      size = [width / 2, height / 2]
      await writeFile(`${pictures}${name}-${theme}.webp`, await sharp(shot).webp({ quality: 88 }).toBuffer())
    }
    index[name] = { digest, width: size[0], height: size[1] }
    console.log(`${name}: ${size.join(' × ')}`)
  }
} finally { await browser.close() }

const names = new Set(examples.map(({ name }) => name))
for (const name of Object.keys(index)) if (!names.has(name)) delete index[name]
for (const file of await readdir(pictures)) if (file.endsWith('.webp') && !names.has(file.replace(/-(light|dark)\.webp$/, ''))) await rm(pictures + file)
await writeFile(pictures + 'examples.json', JSON.stringify(Object.fromEntries(Object.entries(index).sort(([a], [b]) => a < b ? -1 : 1)), null, 2) + '\n')

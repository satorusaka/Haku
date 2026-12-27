// Puts the page's HTML into the built index.html, then drops the build that made it.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const site = new URL('../', import.meta.url),
  page = new URL('dist/index.html', site),
  build = new URL('dist-prerender/', site)
const { html } = (await import(pathToFileURL(new URL('prerender.js', build).pathname).href)) as { html: () => string }
const empty = '<div id="app"></div>',
  before = readFileSync(page, 'utf8'),
  body = html()
if (!before.includes(empty)) throw new Error('dist/index.html has no empty #app to fill')
if (!body.includes('<h1')) throw new Error('The prerendered page has no heading')
writeFileSync(
  page,
  before.replace(empty, () => `<div id="app">${body}</div>`),
)
rmSync(build, { recursive: true })
console.log(`Prerendered ${(body.length / 1024).toFixed(0)} KB of HTML`)

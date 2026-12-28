// Puts each page's HTML into its built file, makes the pages of the widgets and extensions, and writes the changelog's
// feed and the sitemap. Then drops the build that made them.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { pageOf, widgetPageOf, type Extension } from '../src/extension-entry.ts'

const dist = new URL('../dist/', import.meta.url),
  build = new URL('../dist-prerender/', import.meta.url)
const { pages, widgetPages, extensionPages, feed } = (await import(pathToFileURL(new URL('prerender.js', build).pathname).href)) as {
  pages: Record<string, () => string>
  widgetPages: { w: string; title: string; html: () => string }[]
  extensionPages: { extension: Extension; html: () => string }[]
  feed: () => string
}
const empty = '<div id="app"></div>'
const read = (name: string) => readFileSync(new URL(name + '.html', dist), 'utf8')
function write(name: string, page: string, body: string) {
  if (!page.includes(empty)) throw new Error(`${name}.html has no empty #app to fill`)
  if (!body.includes('<h1')) throw new Error(`The prerendered ${name} page has no heading`)
  writeFileSync(
    new URL(name + '.html', dist),
    page.replace(empty, () => `<div id="app">${body}</div>`),
  )
}
for (const [name, html] of Object.entries(pages)) write(name, read(name), html())

for (const folder of ['widgets/', 'extensions/']) mkdirSync(new URL(folder, dist), { recursive: true })
const widget = read('widget'),
  extension = read('extension')
for (const { w, title, html } of widgetPages) write('widgets/' + w, widgetPageOf(widget, w, title), html())
for (const { extension: item, html } of extensionPages) write('extensions/' + item.slug, pageOf(extension, item), html())
// The Worker fills this one for an extension that is newer than the build.
writeFileSync(new URL('extensions/_new.html', dist), extension)
for (const name of ['widget', 'extension']) rmSync(new URL(name + '.html', dist))

const addresses = [
  '/',
  ...Object.keys(pages)
    .filter(name => name !== 'index' && name !== '404')
    .map(name => '/' + name),
  ...widgetPages.map(({ w }) => '/widgets/' + w),
  ...extensionPages.map(({ extension }) => '/extensions/' + extension.slug),
]
writeFileSync(
  new URL('sitemap.xml', dist),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${addresses.map(address => `  <url><loc>https://hakudisplay.dev${address}</loc></url>`).join('\n')}
</urlset>
`,
)
writeFileSync(new URL('changelog.xml', dist), feed())
rmSync(build, { recursive: true })
console.log(`Prerendered ${addresses.length + 1} pages`)

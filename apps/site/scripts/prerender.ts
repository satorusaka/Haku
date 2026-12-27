// Puts each page's HTML into its built file and writes the changelog's feed, then drops the build that made them.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const dist = new URL('../dist/', import.meta.url),
  build = new URL('../dist-prerender/', import.meta.url)
const { pages, feed } = (await import(pathToFileURL(new URL('prerender.js', build).pathname).href)) as {
  pages: Record<string, () => string>
  feed: () => string
}
const empty = '<div id="app"></div>'
for (const [name, html] of Object.entries(pages)) {
  const file = new URL(`${name}.html`, dist),
    before = readFileSync(file, 'utf8'),
    body = html()
  if (!before.includes(empty)) throw new Error(`dist/${name}.html has no empty #app to fill`)
  if (!body.includes('<h1')) throw new Error(`The prerendered ${name} page has no heading`)
  writeFileSync(
    file,
    before.replace(empty, () => `<div id="app">${body}</div>`),
  )
  console.log(`Prerendered ${name}: ${(body.length / 1024).toFixed(0)} KB of HTML`)
}
writeFileSync(new URL('changelog.xml', dist), feed())
rmSync(build, { recursive: true })

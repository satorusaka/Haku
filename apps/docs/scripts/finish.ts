// Runs after the build: writes the 404 page the host serves, and fails when a link on the site leads nowhere.
import { existsSync } from 'node:fs'
import { glob, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { versionAt } from '../app/versions.ts'

const site = new URL('../build/client/', import.meta.url).pathname
const read = (path: string) => readFile(join(site, path), 'utf8')

// Shown at any address, so it can't start the app, which expects to be at /404.
await writeFile(join(site, '404.html'), (await read('404/index.html'))
  .replace(/<script\b[^>]*>.*?<\/script>/gs, '').replace(/<link rel="modulepreload"[^>]*>/g, ''))

const pages = new Map<string, string>()
for await (const file of glob('**/index.html', { cwd: site })) pages.set(`/${file.replace(/\/?index\.html$/, '')}`, await read(file))

const broken = new Set<string>()
for (const [page, html] of pages) {
  for (const [, href = ''] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    if (/^[a-z]+:/i.test(href)) continue
    const url = new URL(href, `http://site${page}`)
    const path = decodeURI(url.pathname).replace(/(.)\/$/, '$1')
    const target = pages.get(path)
    const found = target === undefined
      ? existsSync(join(site, path))
      // A released page can't be corrected when the other guide renames a heading.
      : !url.hash || (versionAt(page)?.tag && versionAt(path)?.guide !== versionAt(page)?.guide) || target.includes(` id="${decodeURIComponent(url.hash.slice(1))}"`)
    if (!found) broken.add(`${page} links to ${href}`)
  }
}
// The index for coding agents.
for (const [, url = ''] of (await read('llms.txt')).matchAll(/\]\((\/[^)]*)\)/g)) if (!existsSync(join(site, url))) broken.add(`/llms.txt links to ${url}`)

if (broken.size) {
  console.error(`Broken links:\n${[...broken].join('\n')}`)
  process.exit(1)
}
console.log(`${pages.size} pages, and every link between them works.`)

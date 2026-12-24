// The author's guide: apps/docs/content/extend. It is on the docs site, and pack.mjs ships it in haku-sdk.
import { statSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const guide = fileURLToPath(new URL('../../../../apps/docs/content/extend/', import.meta.url))
export const pictures = fileURLToPath(new URL('../../../../apps/docs/public/examples/', import.meta.url))

/** Every page of the guide, by its path in the guide's folder. */
export async function guidePages() {
  const files = (await readdir(guide, { recursive: true })).filter(name => name.endsWith('.md')).sort()
  return new Map(await Promise.all(files.map(async name => [name, await readFile(join(guide, name), 'utf8')])))
}

/** The pages as haku-sdk ships them: links to the rest of this repository go to GitHub. */
export async function packagedPages() {
  const repository = fileURLToPath(new URL('../../../../', import.meta.url))
  return new Map([...await guidePages()].map(([name, text]) => [name, text.replace(/\]\((\.\.?\/[^)#]+)(#[^)]*)?\)/g, (link, path, hash = '') => {
    const file = resolve(dirname(join(guide, name)), path)
    if (file.startsWith(guide)) return link
    return `](https://github.com/satorusaka/Haku/${statSync(file).isDirectory() ? 'tree' : 'blob'}/main/${relative(repository, file)}${hash})`
  })]))
}

/** The code blocks a page prints. ```ts example="name" sizes="2x2 4x2"``` is a whole widget, shown with its picture. */
export function codeBlocks(page) {
  return [...page.matchAll(/^```(\w+)([^\n]*)\n(.*?\n)```$/gms)].map(([, language, meta, code]) => ({
    language, code, ...Object.fromEntries([...meta.matchAll(/(\w+)="([^"]*)"/g)].map(([, name, value]) => [name, value])),
  }))
}

/** The widgets the guide shows, each with the sizes its picture draws. */
export async function guideExamples() {
  const examples = []
  for (const [page, text] of await guidePages()) {
    for (const block of codeBlocks(text)) if (block.example) examples.push({ page, name: block.example, sizes: block.sizes.split(' '), code: block.code })
  }
  return examples
}

import { createGetUrl, llms, loader } from 'fumadocs-core/source'
import { defineDocs } from 'fumadocs-mdx/macro'
import { docsRoute, markdownUrl } from './site.ts'
import { editionOf, editions, versionAt, type Edition, type Guide, type Version } from './versions.ts'

const main = defineDocs({
  dir: 'content',
  docs: { postprocess: { includeProcessedMarkdown: true } },
})
// scripts/versions.ts takes these pages from the release tags.
const released = defineDocs({
  dir: '.versions/content',
  docs: { postprocess: { includeProcessedMarkdown: true } },
})

const clients = { main: main.client(), released: released.client() }

/** The page to draw in the browser. `path` starts with the guide, as it does in `content`. */
export function clientPage({ guide, name, tag }: Version, path: string) {
  return tag ? clients.released.getPage(path.replace(guide, `${guide}/${name}`)) : clients.main.getPage(path)
}

const getUrl = createGetUrl(docsRoute)
const mainFiles = main.toFumadocsSource().files
const releasedFiles = released.toFumadocsSource().files

function filesOf({ guide, name, tag }: Version) {
  if (!tag) return mainFiles.filter(file => file.path.startsWith(`${guide}/`))
  const folder = `${guide}/${name}/`
  return releasedFiles.filter(file => file.path.startsWith(folder)).map(file => ({ ...file, path: `${guide}/${file.path.slice(folder.length)}` }))
}

const load = (edition: Edition) => loader({ files: edition.versions.flatMap(filesOf) }, {
  baseUrl: docsRoute,
  url([guide, ...slugs]) {
    const version = edition.versions.find(version => version.guide === guide as Guide)
    return getUrl([guide!, ...version?.isDefault === false ? [version.name] : [], ...slugs])
  },
})

const sources = new Map(editions.map(edition => [edition.name, load(edition)]))
export const sourceOf = (edition: Edition) => sources.get(edition.name)!

export function findPage(pathname: string) {
  const version = versionAt(pathname)
  if (!version) return
  const source = sourceOf(editionOf(version))
  const page = source.getPageByUrl(pathname.replace(/(.)\/$/, '$1'))
  return page && { version, source, page }
}

const llmsOf = (edition: Edition) => llms(sourceOf(edition), {
  renderPage: async page => `# ${page.data.title} (${page.url})\n\n${await page.data.getText('processed')}`,
  renderUrl: item => item.url.endsWith('.md') ? markdownUrl(item.url.slice(0, -3)) : item.url,
})

/** The pages as text. The lists of all pages have the newest releases only. */
export const serveText = (path: string) => llmsOf(editionOf(path.endsWith('.md') ? versionAt(path.slice(0, -3)) : undefined)).serve(path)

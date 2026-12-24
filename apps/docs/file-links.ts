import { existsSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { createGetUrl, getSlugs } from 'fumadocs-core/source'
import { docsRoute, repository } from './app/site.ts'

const content = resolve(import.meta.dirname, 'content')
const checkout = resolve(import.meta.dirname, '../..')
const getUrl = createGetUrl(docsRoute)

type Node = { type: string; url?: string; children?: Node[] }

/** Pages link to files, as they do on GitHub. This points those links at the site, or at GitHub for the other files of the
 * repository, and fails the build when the file doesn't exist. */
export function fileLinks() {
  return (tree: Node, page: { path: string }) => {
    const visit = (node: Node) => {
      if (node.url && (node.type === 'link' || node.type === 'definition')) node.url = siteUrl(node.url, page.path)
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

function siteUrl(url: string, page: string) {
  if (/^([a-z]+:|#)/i.test(url)) return url
  const [path = '', hash] = url.split('#')
  const file = resolve(dirname(page), path)
  if (path.startsWith('/') || !file.startsWith(checkout + sep) || !existsSync(file)) throw Error(`${relative(checkout, page)} links to ${url}, which doesn't exist. Link to the file.`)
  const target = file.startsWith(content + sep) && file.endsWith('.md')
    ? getUrl(getSlugs(relative(content, file)))
    : `${repository}/${statSync(file).isDirectory() ? 'tree' : 'blob'}/main/${relative(checkout, file)}`
  return hash ? `${target}#${hash}` : target
}

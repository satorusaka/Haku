import { existsSync, statSync } from 'node:fs'
import { join, posix, relative, resolve, sep } from 'node:path'
import { repository } from './app/site.ts'
import { allVersions, defaultVersion, guideNames, nextVersion, type Version } from './app/versions.ts'
import { folderOf, kindAt, pageUrl } from './scripts/versions.ts'

const checkout = resolve(import.meta.dirname, '../..')
const content = 'apps/docs/content'

type Node = { type: string; url?: string; children?: Node[] }

/** The version that a file belongs to, and the file's path in the version's folder. */
export function versionOfFile(path: string) {
  const version = allVersions.find(version => path.startsWith(folderOf(version) + sep))
  if (!version) throw Error(`${path} is in no version of a guide.`)
  return { version, file: relative(folderOf(version), path) }
}

/** Pages link to files, as they do on GitHub. This points those links at the page's own version of the site, or at GitHub for
 * the other files of the repository, and fails the build when the file doesn't exist. */
export function fileLinks() {
  return (tree: Node, page: { path: string }) => {
    const { version, file } = versionOfFile(page.path)
    const visit = (node: Node) => {
      if (node.url && (node.type === 'link' || node.type === 'definition')) node.url = siteUrl(node.url, version, `${content}/${version.guide}/${file}`)
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

function siteUrl(url: string, version: Version, page: string) {
  if (/^([a-z]+:|#)/i.test(url)) return url
  const [path = '', hash] = url.split('#')
  const target = posix.join(posix.dirname(page), path)
  const kind = path.startsWith('/') || target.startsWith('..') ? undefined : kindOf(version, target)
  if (!kind) throw Error(`${version.tag ?? 'main'}: ${page} links to ${url}, which doesn't exist. Link to the file.`)
  const address = pageAt(version, target) ?? `${repository}/${kind}/${version.tag ?? 'main'}/${target.replace(/\/$/, '')}`
  return hash ? `${address}#${hash}` : address
}

function kindOf({ tag }: Version, path: string) {
  if (tag) return kindAt(tag, path.replace(/\/$/, ''))
  const file = join(checkout, path)
  return existsSync(file) ? statSync(file).isDirectory() ? 'tree' : 'blob' : undefined
}

function pageAt(version: Version, path: string) {
  const guide = guideNames.find(guide => path.startsWith(`${content}/${guide}/`))
  if (!guide || !path.endsWith('.md')) return
  // Next goes with next, and a release goes with the newest release of the other guide. That one can lack the page: then the
  // link goes to the file on GitHub.
  const target = guide === version.guide ? version : version.tag ? defaultVersion(guide) : nextVersion(guide)
  const file = relative(`${content}/${guide}`, path)
  return existsSync(join(folderOf(target), file)) ? pageUrl(target, file) : undefined
}

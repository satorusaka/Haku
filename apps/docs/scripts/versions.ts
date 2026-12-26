// Takes the pages of each release in versions.json, and the pictures of its examples, from its tag. Runs before the site is built.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createGetUrl, getSlugs } from 'fumadocs-core/source'
import { repository } from '../app/site.ts'
import { allVersions, type Version } from '../app/versions.ts'

const site = resolve(import.meta.dirname, '..')
const git = (...args: string[]) => execFileSync('git', args, { cwd: site, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** The pages of a version. */
export const folderOf = ({ guide, name, tag }: Version) => tag ? join(site, '.versions/content', guide, name) : join(site, 'content', guide)

/** The folder with the pictures of its examples, and their address. */
export const examplesOf = ({ guide, name, tag }: Version) => {
  const url = tag ? `/released/${guide}/${name}` : '/examples'
  return { url, folder: join(site, 'public', url) }
}

/** The address of a page, from its file in `folderOf`. */
export const pageUrl = (version: Version, file: string) => createGetUrl(version.url)(getSlugs(file))

const kinds = new Map<string, string | undefined>()

/** Whether a tag has a file (`blob`) or a folder (`tree`) at a path of the repository. */
export function kindAt(tag: string, path: string) {
  const key = `${tag}:${path}`
  if (!kinds.has(key)) {
    try { kinds.set(key, git('cat-file', '-t', key)) } catch { kinds.set(key, undefined) }
  }
  return kinds.get(key)
}

function fetchTag(tag: string) {
  try { git('rev-parse', '--verify', '--quiet', `refs/tags/${tag}`); return } catch { /* It isn't here yet. */ }
  // CI and Cloudflare have only the last commit. A full clone must not become a shallow one.
  const depth = git('rev-parse', '--is-shallow-repository') === 'true' ? ['--depth=1'] : []
  git('fetch', '--no-tags', ...depth, repository, `refs/tags/${tag}:refs/tags/${tag}`)
}

function take(tag: string, path: string, folder: string) {
  if (!kindAt(tag, path)) throw Error(`${tag} has no ${path}. Is it the right tag in versions.json?`)
  mkdirSync(folder, { recursive: true })
  const archive = execFileSync('git', ['archive', `${tag}:${path}`], { cwd: git('rev-parse', '--show-toplevel'), maxBuffer: 2 ** 28 })
  execFileSync('tar', ['-x', '-C', folder], { input: archive })
}

if (import.meta.main) {
  rmSync(join(site, '.versions'), { recursive: true, force: true })
  rmSync(join(site, 'public/released'), { recursive: true, force: true })
  for (const version of allVersions) {
    if (!version.tag) continue
    fetchTag(version.tag)
    take(version.tag, `apps/docs/content/${version.guide}`, folderOf(version))
    if (version.guide === 'extend') take(version.tag, 'apps/docs/public/examples', examplesOf(version).folder)
    console.log(`${version.url}: ${version.tag}`)
  }
}

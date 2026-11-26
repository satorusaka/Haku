import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'

/**
 * A GitHub reader for Server v1's extension routes that serves release directories from disk, so a rehearsal can
 * install a real extension release without network access. Each repository gets a fixed id and one tagged commit per
 * release; the newest release listed is the latest.
 */
export async function fakeGitHubExtensions(releases) {
  const files = new Map()
  const tags = new Map()
  const repositories = new Map()
  const latest = new Map()
  for (const { directory } of releases) {
    const manifestBytes = await readFile(new URL('haku-extension.json', directory))
    const manifest = JSON.parse(manifestBytes)
    const sha = randomBytes(20).toString('hex')
    const file = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
    files.set(manifest.repository + '/haku-extension.json?ref=' + sha, file(manifestBytes))
    for (const { path } of [...manifest.widgets, ...(manifest.connector ? [manifest.connector] : [])]) {
      files.set(manifest.repository + '/' + path + '?ref=' + sha, file(await readFile(new URL(path, directory))))
    }
    tags.set(manifest.repository + '/git/ref/tags/v' + manifest.version, { ref: 'refs/tags/v' + manifest.version, object: { type: 'commit', sha } })
    if (!repositories.has(manifest.repository)) repositories.set(manifest.repository, 9000 + repositories.size)
    latest.set(manifest.repository, manifest.version)
  }
  return {
    async read(path) {
      const [, repo, tail] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(path) ?? []
      if (!repositories.has(repo)) throw new HttpReadError('httpStatus', 404)
      if (!tail) return { id: repositories.get(repo), full_name: repo, private: false, default_branch: 'main' }
      if (tail === '/releases/latest') return { tag_name: 'v' + latest.get(repo), draft: false }
      const found = tail.startsWith('/contents/') ? files.get(repo + '/' + tail.slice('/contents/'.length)) : tags.get(repo + tail)
      if (!found) throw new HttpReadError('httpStatus', 404)
      return found
    },
  }
}

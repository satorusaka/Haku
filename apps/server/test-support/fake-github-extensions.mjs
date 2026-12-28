import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { sha256 } from '@haku/extension-host/release'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'

/**
 * A GitHub reader for Server v1's extension routes that serves release directories from disk, so a rehearsal can
 * install a real extension release without network access. Each repository gets a fixed id and one tagged commit per
 * release; the last release listed for a repository is its latest. `/releases` lists them newest first.
 *
 * A release may be re-tagged under another `version` to stage failures: `tamper` serves its first widget with bytes
 * that no longer match the manifest digest, and `haku` names the oldest Haku it works on.
 * `catalog` publishes a haku-catalog.json listing the given repositories, pinned to their fake releases, and
 * `community` publishes a haku-community.json the same way, with what `state.blocked` holds.
 */
export async function fakeGitHubExtensions(releases, { catalog, community } = {}) {
  const files = new Map()
  const tags = new Map()
  const repositories = new Map()
  const latest = new Map()
  const listed = new Map()
  const pins = new Map()
  const file = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
  const register = repository => { if (!repositories.has(repository)) repositories.set(repository, String(9000 + repositories.size)) }
  for (const { directory, version, tamper = false, haku, latest: isLatest = true } of releases) {
    const manifest = JSON.parse(await readFile(new URL('haku-extension.json', directory)))
    if (version) manifest.version = version
    if (haku) manifest.compatibility = { serverMajor: 1, haku }
    const sha = randomBytes(20).toString('hex')
    const artifacts = [...manifest.widgets, ...(manifest.complications ?? []), ...(manifest.capabilities ?? []), ...(manifest.runtime ? [manifest.runtime.module] : [])]
    for (const [index, artifact] of artifacts.entries()) {
      let bytes = await readFile(new URL(artifact.path, directory))
      artifact.sha256 = sha256(bytes)
      if (tamper && index === 0) bytes = Buffer.concat([bytes, Buffer.from(' ')])
      for (const ref of [sha, 'v' + manifest.version]) files.set(manifest.repository + '/' + artifact.path + '?ref=' + ref, file(bytes))
    }
    const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2))
    pins.set(manifest.repository + '@' + manifest.version, { commit: sha, manifestDigest: sha256(manifestBytes) })
    const manifestFile = file(manifestBytes)
    files.set(manifest.repository + '/haku-extension.json?ref=' + sha, manifestFile)
    files.set(manifest.repository + '/haku-extension.json?ref=v' + manifest.version, manifestFile)
    const published = listed.get(manifest.repository) ?? []
    published.push({ tag_name: 'v' + manifest.version, draft: false, prerelease: false,
      published_at: new Date(Date.UTC(2026, 10, 10 + published.length, 9)).toISOString() })
    listed.set(manifest.repository, published)
    tags.set(manifest.repository + '/git/ref/tags/v' + manifest.version, { ref: 'refs/tags/v' + manifest.version, object: { type: 'commit', sha } })
    register(manifest.repository)
    if (isLatest) latest.set(manifest.repository, manifest.version)
  }
  // `state.catalogVersions` ({ repository: version }) moves an entry's pin, as a catalog maintainer would.
  const state = { available: true, catalogVersions: {}, blocked: undefined }
  const catalogFile = ({ entries }, list) => file(Buffer.from(JSON.stringify({ formatVersion: 1, [list]: entries.map(entry => {
    const version = state.catalogVersions[entry.repository] ?? entry.version
    // Entries are pinned to the fake releases' commits and manifest digests unless they give their own (HAK-401).
    return { ...pins.get(entry.repository + '@' + version), ...entry, version }
  }), ...list === 'extensions' && state.blocked && { blocked: state.blocked } })))
  if (catalog) register(catalog.repository)
  if (community) register(community.repository)
  return {
    state,
    async read(path) {
      if (!state.available) throw new HttpReadError('unreachable')
      const [, repo, tail] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(path) ?? []
      if (!repositories.has(repo)) throw new HttpReadError('httpStatus', 404)
      if (!tail) return { id: Number(repositories.get(repo)), full_name: repo, private: false, default_branch: 'main' }
      if (tail === '/releases/latest') return { tag_name: 'v' + latest.get(repo), draft: false }
      if (tail.startsWith('/releases?')) return [...(listed.get(repo) ?? [])].reverse()
      const contents = tail.startsWith('/contents/') ? repo + '/' + tail.slice('/contents/'.length) : undefined
      const found = catalog && contents === catalog.repository + '/haku-catalog.json?ref=HEAD' ? catalogFile(catalog, 'repositories')
        : community && contents === community.repository + '/haku-community.json?ref=HEAD' ? catalogFile(community, 'extensions')
        : contents ? files.get(contents) : tags.get(repo + tail)
      if (!found) throw new HttpReadError('httpStatus', 404)
      return found
    },
  }
}

/**
 * A raw.githubusercontent.com reader over a fake that answers GitHub's contents API, so fixtures keep one file table:
 * the server reads files raw (HAK-374), while the fake stores them as `/repos/<repo>/contents/<path>?ref=<ref>`.
 */
export function githubRawFromContents(read) {
  return async (repository, ref, path, limit, signal) => {
    const file = await read('/repos/' + repository + '/contents/' + path + '?ref=' + ref, limit, signal)
    const bytes = Buffer.from(file.content, 'base64')
    if (bytes.length > limit) throw new HttpReadError('incompatible')
    return bytes
  }
}

/** Extension options for a fake GitHub contents reader: the API reads and the raw file reads it also answers. */
export const githubExtensions = read => ({ githubRead: read, githubRaw: githubRawFromContents(read) })

/** A GitHub device sign-in (HAK-375) that approves each code on its second check, as the account `rehearsal-owner`. */
export function fakeGitHubDevice({ login = 'rehearsal-owner' } = {}) {
  const polls = new Map()
  return {
    async requestCode() {
      const deviceCode = randomBytes(8).toString('hex')
      polls.set(deviceCode, 0)
      return { device_code: deviceCode, user_code: 'HAKU-' + randomBytes(2).toString('hex').toUpperCase(), verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 2 }
    },
    async pollToken(_clientId, deviceCode) {
      const count = (polls.get(deviceCode) ?? 0) + 1
      polls.set(deviceCode, count)
      return count < 2 ? { error: 'authorization_pending' } : { access_token: 'gho_rehearsal_' + deviceCode }
    },
    async user() { return { login } },
  }
}

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { compareVersions } from '@haku/contracts'
import { createGitHubExtensions } from '../src/v1/modules/extensions/github.ts'
import { memoryReadStore } from '../src/v1/modules/extensions/github-reads.ts'
import { releaseNotes } from '../src/v1/modules/extensions/release-notes.ts'
import { HttpReadError, rateLimitRetryAt } from '../src/v1/modules/integrations/bounded-http.ts'

// HAK-374: GitHub allows 60 unauthenticated API requests an hour for a whole network, so Haku reads file contents
// from raw.githubusercontent.com and keeps its API calls few, cached and stopped while the limit is used up.

const sample = new URL('../../../examples/sample-metrics/', import.meta.url)
const repository = 'example-public/haku-sample-metrics'
const catalogRepository = 'example-public/haku-catalog'

async function fakeGitHub() {
  const manifest = await readFile(new URL('releases/1.1.0/haku-extension.json', sample))
  const catalog = await readFile(new URL('haku-catalog.json', sample))
  const state = { api: [], raw: [], tokens: [], limitedUntil: 0, rawLimitedUntil: 0 }
  const limited = () => new HttpReadError('httpStatus', 403, state.limitedUntil)
  return {
    state,
    async read(path, _limit, _signal, token) {
      state.api.push(path)
      state.tokens.push(token)
      if (Date.now() < state.limitedUntil) throw limited()
      if (path === '/repos/' + repository + '/releases?per_page=30') {
        return [{ tag_name: 'v1.1.0', draft: false, prerelease: false, published_at: '2026-12-01T00:00:00Z', body: 'Shows **used** space too.' }]
      }
      throw new HttpReadError('httpStatus', 404)
    },
    async raw(repo, ref, path) {
      state.raw.push(repo + '@' + ref + ':' + path)
      const until = Math.max(state.limitedUntil, state.rawLimitedUntil)
      if (Date.now() < until) throw new HttpReadError('httpStatus', 429, until)
      if (repo === catalogRepository && ref === 'HEAD' && path === 'haku-catalog.json') return catalog
      if (repo === repository && ref === 'v1.1.0' && path === 'haku-extension.json') return manifest
      throw new HttpReadError('httpStatus', 404)
    },
  }
}

test('rate-limited answers say when to try again', () => {
  const now = 1_000_000
  assert.equal(rateLimitRetryAt(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000' }, now), 2_000_000)
  assert.equal(rateLimitRetryAt(429, { 'retry-after': '30' }, now), now + 30_000)
  assert.equal(rateLimitRetryAt(403, { 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': '2000' }, now), undefined,
    'A 403 with requests left is a refusal, not a rate limit.')
  assert.equal(rateLimitRetryAt(404, { 'retry-after': '30' }, now), undefined)
})

test('the official catalog and release manifests come from raw files, not the API', async () => {
  const github = await fakeGitHub()
  const extensions = createGitHubExtensions({ officialRepository: catalogRepository, read: github.read, raw: github.raw })
  const catalog = await extensions.browseOfficial()
  assert.equal(catalog.status, 'ready')
  assert.equal(catalog.items[0].repository, repository)
  assert.deepEqual(github.state.api, [], 'Browsing the catalog makes no API call.')

  const releases = await extensions.releases(repository)
  assert.deepEqual(releases.map(release => [release.version, release.compatibility]), [['1.1.0', 'compatible']])
  assert.deepEqual(releases[0].notes, [{ kind: 'text', text: 'Shows used space too.' }])
  assert.deepEqual(github.state.api, ['/repos/' + repository + '/releases?per_page=30'], 'A release list costs one API call.')
  assert.deepEqual(github.state.raw.slice(1), [repository + '@v1.1.0:haku-extension.json'])
})

test('a rate limit is its own problem, stops further API calls and keeps showing what was listed', async t => {
  const github = await fakeGitHub()
  const extensions = createGitHubExtensions({ read: github.read, raw: github.raw, token: () => 'connected-token' })
  const listed = await extensions.releases(repository)
  assert.deepEqual(github.state.tokens, ['connected-token'], 'A connected account\'s token goes with API calls.')

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  t.mock.timers.tick(6 * 60 * 1000)
  github.state.limitedUntil = Date.now() + 10 * 60 * 1000
  assert.deepEqual(await extensions.releases(repository), listed, 'An expired list is still served while GitHub refuses.')

  const calls = github.state.api.length
  await assert.rejects(extensions.releases(repository + '-other'), error => {
    assert.equal(error.status, 429)
    assert.equal(error.code, 'GITHUB_RATE_LIMITED')
    assert.equal(error.details.retryAt, new Date(github.state.limitedUntil).toISOString())
    assert.ok(error.retryAfter > 0 && error.retryAfter <= 600)
    return true
  })
  assert.equal(github.state.api.length, calls, 'No API call is made until the limit resets.')

  await assert.rejects(extensions.stage(repository, '1.1.0'), { code: 'GITHUB_RATE_LIMITED' })
  assert.equal(github.state.api.length, calls)
})

test('what was read before shows at once and is read again behind it (HAK-774)', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const commit = 'a'.repeat(40)
  const state = { notes: 'First.', gone: false, api: 0, raw: 0, changed: 0 }
  const store = memoryReadStore()
  const options = {
    store, changed: () => { state.changed++ },
    async read(path) {
      state.api++
      if (path === '/repos/' + repository) return { id: 7, full_name: repository, private: false, default_branch: 'main' }
      if (state.gone) throw new HttpReadError('httpStatus', 404)
      if (path.includes('/releases?')) return [{ tag_name: 'v1.1.0', draft: false, prerelease: false, published_at: null, body: state.notes }]
      return { ref: 'refs/tags/v1.1.0', object: { type: 'commit', sha: commit } }
    },
    async raw(_repo, _ref, path) {
      state.raw++
      return readFile(new URL('releases/1.1.0/' + path, sample))
    },
  }
  const extensions = createGitHubExtensions(options)
  const notes = async () => (await extensions.releases(repository))[0].notes[0].text
  const settle = () => new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(await notes(), 'First.')
  const staged = await extensions.stage(repository, '1.1.0')

  // A restarted server has it all without asking GitHub, the release's files included.
  Object.assign(state, { api: 0, raw: 0 })
  const restarted = createGitHubExtensions(options)
  assert.equal((await restarted.releases(repository))[0].version, '1.1.0')
  assert.deepEqual(await restarted.stage(repository, '1.1.0'), staged)
  assert.deepEqual([state.api, state.raw], [0, 0])
  // Installing doesn't use what a preview kept.
  await extensions.stage(repository, '1.1.0', staged.manifestDigest)
  assert.ok(state.api === 2 && state.raw > 1)

  t.mock.timers.tick(6 * 60 * 1000)
  assert.equal(await notes(), 'First.')
  await settle()
  assert.equal(state.changed, 0, 'Nothing changed, so Studio hears nothing.')
  t.mock.timers.tick(6 * 60 * 1000)
  state.notes = 'Second.'
  assert.equal(await notes(), 'First.', 'Nobody waits for GitHub.')
  await settle()
  assert.equal(state.changed, 1)
  assert.equal(await notes(), 'Second.')

  t.mock.timers.tick(3 * 24 * 60 * 60 * 1000)
  state.notes = 'Third.'
  assert.equal(await notes(), 'Third.', 'What is days old is read again first.')

  t.mock.timers.tick(6 * 60 * 1000)
  state.gone = true
  assert.equal(await notes(), 'Third.')
  await settle()
  assert.equal(state.changed, 2)
  await assert.rejects(extensions.releases(repository), { code: 'INVALID_EXTENSION_SOURCE' })
})

test('a rate-limited raw file is a rate limit too', async () => {
  const github = await fakeGitHub()
  github.state.rawLimitedUntil = Date.now() + 60_000
  const extensions = createGitHubExtensions({ officialRepository: catalogRepository, read: github.read, raw: github.raw })
  // A manifest GitHub won't serve yet doesn't become an "unknown" release: the list waits for the limit.
  await assert.rejects(extensions.releases(repository), { status: 429, code: 'GITHUB_RATE_LIMITED' })
  // Browsing never fails outright: with nothing cached the catalog is unavailable rather than an error.
  assert.equal((await extensions.browseOfficial()).status, 'unavailable')
})

test('a repository’s summary is read once an hour, from raw files apart from its release list (HAK-594)', async t => {
  const github = await fakeGitHub()
  const raw = async (repo, ref, path) => {
    if (ref !== 'v1.1.0' || path === 'haku-extension.json') return github.raw(repo, ref, path)
    if (Date.now() < github.state.limitedUntil) throw new HttpReadError('httpStatus', 429, github.state.limitedUntil)
    github.state.raw.push(path)
    return readFile(new URL('releases/1.1.0/' + path, sample))
  }
  const extensions = createGitHubExtensions({ read: github.read, raw })
  const [first, second] = await Promise.all([extensions.summary(repository), extensions.summary(repository)])
  assert.equal(first.manifest.version, '1.1.0')
  assert.equal(first.widgets.length, first.manifest.widgets.length)
  assert.equal(second, first)
  assert.deepEqual(github.state.api, ['/repos/' + repository + '/releases?per_page=30'])

  // A pinned version is given, so reading it makes no API call.
  assert.equal((await extensions.summary(repository, '1.1.0')).manifest.version, '1.1.0')
  assert.equal(github.state.api.length, 1)
  await assert.rejects(extensions.summary(repository, '9.9.9'), { status: 422 })

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  t.mock.timers.tick(61 * 60 * 1000)
  github.state.limitedUntil = Date.now() + 10 * 60 * 1000
  assert.equal((await extensions.summary(repository, '1.1.0')).manifest.version, '1.1.0', 'What was read is still shown while GitHub refuses.')
  await assert.rejects(extensions.summary(repository + '-other'), { code: 'GITHUB_RATE_LIMITED' })
})

test('refreshing a summary reads the release list again, at most once a minute (HAK-601)', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const github = await fakeGitHub()
  const raw = (repo, ref, path) => ref !== 'v1.1.0' || path === 'haku-extension.json' ? github.raw(repo, ref, path)
    : readFile(new URL('releases/1.1.0/' + path, sample))
  const extensions = createGitHubExtensions({ read: github.read, raw })
  const first = await extensions.summary(repository)
  assert.equal(await extensions.summary(repository, undefined, true), first, 'Read moments ago.')
  assert.equal(github.state.api.length, 1)
  t.mock.timers.tick(61 * 1000)
  assert.equal(await extensions.summary(repository), first)
  assert.equal(github.state.api.length, 1)
  assert.notEqual(await extensions.summary(repository, undefined, true), first)
  assert.equal(github.state.api.length, 2)
  await extensions.summary(repository, undefined, true)
  assert.equal(github.state.api.length, 2)
  // A pinned version is given, so refreshing it makes no API call.
  await extensions.summary(repository, '1.1.0', true)
  assert.equal(github.state.api.length, 2)
})

test('versions sort by semantic version precedence, prereleases below their release (HAK-394)', () => {
  const sorted = ['1.0.0-alpha.beta', '1.0.0', '1.0.0-rc.10', '1.0.0-beta.2', '1.0.0-alpha', '1.0.0-rc.2', '1.0.0-beta.11',
    '1.0.0-alpha.1', '1.0.0-beta', '0.9.9', '1.10.0', '1.2.0'].sort(compareVersions)
  assert.deepEqual(sorted, ['1.10.0', '1.2.0', '1.0.0', '1.0.0-rc.10', '1.0.0-rc.2', '1.0.0-beta.11', '1.0.0-beta.2', '1.0.0-beta',
    '1.0.0-alpha.beta', '1.0.0-alpha.1', '1.0.0-alpha', '0.9.9'])
})

test('the release offered is the newest compatible one, newer than the active release (HAK-394)', async () => {
  const base = JSON.parse(await readFile(new URL('releases/1.1.0/haku-extension.json', sample), 'utf8'))
  // Listed by date, as GitHub does: a run of prereleases after the newest stable, and an incompatible 3.0.0.
  const tags = [['3.1.0-rc.2', true], ['3.1.0-rc.1', true], ['3.0.0', false], ...Array.from({ length: 12 }, (_, index) =>
    ['1.5.0-beta.' + index, true]), ['2.0.0', false], ['1.1.0', false], ['1.0.0', false]]
  const extensions = createGitHubExtensions({
    async read(path) {
      if (path === '/repos/' + repository + '/releases?per_page=30') {
        return tags.map(([version, prerelease]) => ({ tag_name: 'v' + version, draft: false, prerelease, published_at: null }))
      }
      throw new HttpReadError('httpStatus', 404)
    },
    async raw(_repo, ref) {
      const version = ref.slice(1)
      return Buffer.from(JSON.stringify({ ...base, version, ...(version === '3.0.0' ? { compatibility: { serverMajor: 99 } } : {}) }))
    },
  })
  const listed = await extensions.releases(repository)
  assert.deepEqual(listed.map(item => item.version), ['3.1.0-rc.2', '3.1.0-rc.1', '3.0.0', '2.0.0', '1.5.0-beta.11', '1.5.0-beta.10',
    '1.5.0-beta.9', '1.5.0-beta.8', '1.1.0', '1.0.0'], 'A run of prereleases doesn\'t push stable releases off the list.')
  assert.equal(listed[2].compatibility, 'incompatible')
  assert.equal(await extensions.newestRelease(repository), '2.0.0', 'A new install takes the newest compatible stable release.')
  assert.equal(await extensions.newestRelease(repository, '1.0.0'), '2.0.0')
  assert.equal(await extensions.newestRelease(repository, '2.0.0'), null, 'An incompatible newer release isn\'t an update.')
  assert.equal(await extensions.newestRelease(repository, '3.1.0-rc.1'), '3.1.0-rc.2', 'Someone on a prerelease is offered the next one.')
  assert.equal(await extensions.newestRelease(repository, '2.5.0'), null, 'A newer active release is never offered a downgrade.')
})

test('a release must match the commit and manifest digest the catalog pinned (HAK-401)', async () => {
  const release = new URL('releases/1.1.0/', sample)
  const files = Object.fromEntries(await Promise.all(['haku-extension.json', 'storage.widget.json', 'runtime.js']
    .map(async name => [name, await readFile(new URL(name, release))])))
  const pinned = JSON.parse(await readFile(new URL('haku-catalog.json', sample)))
  let commit = pinned.repositories[0].commit
  const github = (catalog) => createGitHubExtensions({
    officialRepository: catalogRepository,
    async read(path) {
      if (path === '/repos/' + repository) return { id: 7, full_name: repository, private: false, default_branch: 'main' }
      if (path === '/repos/' + repository + '/git/ref/tags/v1.1.0') return { ref: 'refs/tags/v1.1.0', object: { type: 'commit', sha: commit } }
      throw new HttpReadError('httpStatus', 404)
    },
    async raw(repo, ref, path) {
      if (repo === catalogRepository && path === 'haku-catalog.json') return Buffer.from(JSON.stringify(catalog))
      if (repo === repository && ref === commit && files[path]) return files[path]
      throw new HttpReadError('httpStatus', 404)
    },
  })
  assert.equal((await github(pinned).stage(repository, '1.1.0')).pin, 'match')
  commit = '2'.repeat(40)
  assert.equal((await github(pinned).stage(repository, '1.1.0')).pin, 'mismatch', 'The tag moved to another commit.')
  const repinned = { ...pinned, repositories: [{ ...pinned.repositories[0], commit, manifestDigest: '0'.repeat(64) }] }
  assert.equal((await github(repinned).stage(repository, '1.1.0')).pin, 'mismatch', 'The manifest isn\'t the one reviewed.')
  const elsewhere = { ...pinned, repositories: [{ ...pinned.repositories[0], version: '1.0.0' }] }
  assert.equal((await github(elsewhere).stage(repository, '1.1.0')).pin, null, 'Only the version the catalog recommends is pinned.')
})

test('the community catalog may gain fields, and is refused whole when an entry is wrong or listed twice (HAK-763)', async () => {
  const entry = { repository, title: 'Buses', author: 'Kai', description: 'Bus times.', version: '1.1.0', commit: 'a'.repeat(40), manifestDigest: 'b'.repeat(64) }
  const read = async (extensions, blocked) => createGitHubExtensions({
    communityRepository: 'example-public/community',
    raw: async (_repository, _ref, path) => {
      assert.equal(path, 'haku-community.json')
      return Buffer.from(JSON.stringify({ formatVersion: 1, addedLater: true, extensions, blocked }))
    },
  }).browseCommunity()
  assert.deepEqual(await read([{ ...entry, addedAt: '2026-12-27' }]), { status: 'ready', items: [entry], blocked: [] })
  // A blocked release isn't listed (HAK-764).
  const block = { repository, versions: ['1.1.0'], reason: 'Harmful.' }
  assert.deepEqual(await read([entry], [block]), { status: 'ready', items: [], blocked: [block] })
  assert.deepEqual((await read([entry], [{ ...block, versions: ['1.0.0'] }])).items, [entry])
  assert.equal((await read([entry, entry])).status, 'unavailable')
  assert.equal((await read([{ ...entry, commit: 'main' }])).status, 'unavailable')
})

test('release notes become plain headings, paragraphs and items (HAK-591)', () => {
  const note = (kind, text) => ({ kind, text })
  assert.deepEqual(releaseNotes('For Haku 0.1.0, which can\'t install\r\nearlier versions.\r\n\r\n## Changes ##\n* **Rows** stay [level](https://x.test)\n  even when wrapped\n1. `2×2` up to 8×8\n- [x] Done\n\nThanks'),
    [note('text', 'For Haku 0.1.0, which can\'t install earlier versions.'), note('heading', 'Changes'), note('item', 'Rows stay level even when wrapped'),
      note('item', '2×2 up to 8×8'), note('item', 'Done'), note('text', 'Thanks')])
  assert.deepEqual(releaseNotes('<!-- draft\nnote --><img src=x onerror=alert(1)>\n![shot](https://x.test/a.png)\n| a | b |\n---\n## Empty\n## What\'s Changed\n* Fix by @someone in https://github.com/a/b/pull/1\n\n**Full Changelog**: https://github.com/a/b/compare/v1...v2'),
    [note('heading', 'What\'s Changed'), note('item', 'Fix')])
  assert.deepEqual(releaseNotes(''), [])
  const long = releaseNotes('- ' + 'a'.repeat(500) + '\n' + '- b\n'.repeat(40))
  assert.deepEqual([long.length, long[0].text.length, long[1].text, long.at(-1).text], [30, 401, 'b', 'b…'])
  assert.ok(releaseNotes('<!--'.repeat(50_000)).length === 0)
})

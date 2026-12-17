import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createGitHubExtensions } from '../src/v1/modules/extensions/github.ts'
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
      if (path === '/repos/' + repository + '/releases?per_page=10') {
        return [{ tag_name: 'v1.1.0', draft: false, prerelease: false, published_at: '2026-12-01T00:00:00Z' }]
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

test('the curated catalog and release manifests come from raw files, not the API', async () => {
  const github = await fakeGitHub()
  const extensions = createGitHubExtensions({ curatedRepository: catalogRepository, read: github.read, raw: github.raw })
  const catalog = await extensions.browse()
  assert.equal(catalog.curatedStatus, 'ready')
  assert.equal(catalog.items[0].repository, repository)
  assert.deepEqual(github.state.api, [], 'Browsing the catalog makes no API call.')

  const releases = await extensions.releases(repository)
  assert.deepEqual(releases.map(release => [release.version, release.compatibility]), [['1.1.0', 'compatible']])
  assert.deepEqual(github.state.api, ['/repos/' + repository + '/releases?per_page=10'], 'A release list costs one API call.')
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
  await assert.rejects(extensions.latestVersion(repository), error => {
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

test('a rate-limited raw file is a rate limit too', async () => {
  const github = await fakeGitHub()
  github.state.rawLimitedUntil = Date.now() + 60_000
  const extensions = createGitHubExtensions({ curatedRepository: catalogRepository, read: github.read, raw: github.raw })
  // A manifest GitHub won't serve yet doesn't become an "unknown" release: the list waits for the limit.
  await assert.rejects(extensions.releases(repository), { status: 429, code: 'GITHUB_RATE_LIMITED' })
  // Browsing never fails outright: with nothing cached the catalog is unavailable rather than an error.
  assert.equal((await extensions.browse()).curatedStatus, 'unavailable')
})

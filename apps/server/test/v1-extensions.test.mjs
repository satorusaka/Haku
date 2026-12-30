import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import { createMetricsFixture } from '../../../examples/sample-metrics/provider.mjs'
import { createV1App } from '../src/v1/app.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { invalidateV1RestoredAccess } from '../src/v1/restore.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { githubRawFromContents } from '../test-support/fake-github-extensions.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const sampleRepository = 'example-public/haku-sample-metrics'
const officialRepository = 'example-public/haku-catalog'
const customRepository = 'example-public/another-repo'
const widgetRepository = 'example-public/widget-only'
const moduleRepository = 'example-public/module-only'
const sample = new URL('../../../examples/sample-metrics/', import.meta.url)
const sampleFile = path => readFile(new URL(path, sample))
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
const credential = 'fixture-metrics-token'
const password = 'test-only-extension-password'

async function waitFor(predicate, timeout = 15000) {
  const expires = Date.now() + timeout
  while (Date.now() < expires) {
    const result = await predicate()
    if (result) return result
    await sleep(40)
  }
  assert.fail('The expected observation or status was not reached.')
}

async function githubFixture() {
  const files = new Map()
  const tags = new Map()
  const listed = new Map()
  const failing = new Set()
  let reads = 0
  let available = true
  let sameNameId = 91
  const pins = new Map()
  const base = JSON.parse(await sampleFile('releases/1.0.0/haku-extension.json'))
  const sourceWidget = JSON.parse(await sampleFile('releases/1.0.0/storage.widget.json'))
  // The sample's extension code, which reads the metrics endpoint the Owner types (HAK-235).
  const sourceModule = await sampleFile('releases/1.0.0/runtime.js')

  function list(repository, version, { prerelease = false, draft = false } = {}) {
    const releases = listed.get(repository) ?? []
    releases.push({ tag_name: 'v' + version, draft, prerelease, published_at: '2026-11-' + String(10 + releases.length) + 'T09:00:00Z' })
    listed.set(repository, releases)
  }

  function release(repository, version, widget, module,
    { invalidDigest = false, annotated = false, id = base.id, haku, prerelease, draft, connector = false } = {}) {
    const sha = randomBytes(20).toString('hex')
    const manifest = { ...base, id, repository, version, widgets: [], ...(haku ? { compatibility: { serverMajor: 1, haku } } : {}) }
    if (widget) {
      const bytes = jsonBytes(widget)
      manifest.widgets.push({ path: 'storage.widget.json', sha256: invalidDigest ? '0'.repeat(64) : sha256(bytes) })
      files.set(repository + '/storage.widget.json?ref=' + sha, fromFile(bytes))
    }
    if (module) {
      manifest.runtime = { ...base.runtime, module: { path: 'runtime.js', sha256: sha256(module) } }
      files.set(repository + '/runtime.js?ref=' + sha, fromFile(module))
    } else {
      delete manifest.runtime
      delete manifest.connection
    }
    if (connector) manifest.connector = { path: 'metrics.connector.json', sha256: '0'.repeat(64) }
    files.set(repository + '/haku-extension.json?ref=' + sha, fromFile(jsonBytes(manifest)))
    files.set(repository + '/haku-extension.json?ref=v' + version, fromFile(jsonBytes(manifest)))
    pins.set(repository + '@' + version, { commit: sha, manifestDigest: sha256(jsonBytes(manifest)) })
    list(repository, version, { prerelease, draft })
    const commit = { type: 'commit', sha }
    let object = commit
    if (annotated) {
      const tag = randomBytes(20).toString('hex')
      object = { type: 'tag', sha: tag }
      tags.set(repository + '/git/tags/' + tag, { object: commit })
    }
    tags.set(repository + '/git/ref/tags/v' + version, { ref: 'refs/tags/v' + version, object })
  }

  release(sampleRepository, '1.0.0', sourceWidget, sourceModule, { annotated: true })
  release(sampleRepository, '1.1.0', JSON.parse(await sampleFile('releases/1.1.0/storage.widget.json')),
    await sampleFile('releases/1.1.0/runtime.js'))
  release(sampleRepository, '2.0.0', { ...sourceWidget, release: '2.0.0', layouts: [{ ...sourceWidget.layouts[0], footprint: '3x2' }] }, sourceModule)
  // 2.0.1: 2.0.0's widget with changed code, which a held display must not be left reading (HAK-512).
  release(sampleRepository, '2.0.1', { ...sourceWidget, release: '2.0.1', layouts: [{ ...sourceWidget.layouts[0], footprint: '3x2' }] },
    Buffer.concat([sourceModule, Buffer.from('\n// 2.0.1\n')]))
  release(sampleRepository, '2.1.0', sourceWidget, sourceModule)
  release(sampleRepository, '3.0.0', sourceWidget, sourceModule, { invalidDigest: true })
  release(sampleRepository, '3.1.0-rc.1', sourceWidget, sourceModule, { prerelease: true })
  release(sampleRepository, '4.0.0', sourceWidget, sourceModule, { haku: '0.3.0' })
  release(sampleRepository, '5.0.0', sourceWidget, sourceModule, { draft: true })
  list(sampleRepository, '0.9.0')
  listed.get(sampleRepository).push({ tag_name: 'nightly', draft: false, prerelease: true, published_at: null })
  release(customRepository, '1.0.0', sourceWidget, undefined)
  release(customRepository, '1.1.0', undefined, sourceModule)
  release(widgetRepository, '1.0.0', { ...sourceWidget, key: 'example.widget.storage' }, undefined, { id: 'example.widget' })
  release(moduleRepository, '1.0.0', undefined, sourceModule, { id: 'example.module' })
  // A release from before HAK-235 that still ships a JSON connector.
  release(moduleRepository, '0.9.0', undefined, undefined, { id: 'example.module', connector: true })
  // The sample catalog, pinned to the commits and manifest digests these fake releases have (HAK-401).
  const catalog = JSON.parse(await sampleFile('haku-catalog.json'))
  for (const entry of catalog.repositories) Object.assign(entry, pins.get(entry.repository + '@' + entry.version))
  files.set(officialRepository + '/haku-catalog.json?ref=HEAD', fromFile(jsonBytes(catalog)))

  return {
    set available(value) { available = value },
    set sameNameId(value) { sameNameId = value },
    get reads() { return reads },
    failing,
    async read(path) {
      reads++
      if (!available || failing.has(path)) throw new HttpReadError('unreachable')
      const [, repo, tail] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(path)
      const repoIds = { [sampleRepository]: sameNameId, [officialRepository]: 92, [customRepository]: 93,
        [widgetRepository]: 94, [moduleRepository]: 95 }
      if (!tail && Object.hasOwn(repoIds, repo)) return { id: repoIds[repo], full_name: repo, private: false, default_branch: 'main' }
      if (tail === '/releases?per_page=30') return listed.get(repo) ?? []
      const found = tail.startsWith('/contents/') ? files.get(repo + '/' + tail.slice('/contents/'.length)) : tags.get(repo + tail)
      if (!found) throw new HttpReadError('httpStatus', 404)
      return found
    },
  }
}

test('extensions verify GitHub releases and retain published bindings through update, rollback and restore', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_extensions_' + suffix
  const role = 'haku_extension_serve_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let fixture, pool, lifecycle, app
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    if (fixture?.server.listening) {
      fixture.server.closeAllConnections()
      await new Promise(resolve => fixture.server.close(resolve))
    }
    await pool?.end()
    try {
      await waitFor(async () => (await admin.query(
        'SELECT NOT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = $1) AS disconnected', [name],
      )).rows[0].disconnected)
      await admin.query('DROP DATABASE IF EXISTS ' + name)
      await admin.query('DROP ROLE IF EXISTS ' + role)
    } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migrationUrl = url.href
  const migration = await acquireV1Database(migrationUrl, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedBuiltins(pool)
  const key = randomBytes(32)
  // The module refreshes every 300 ms here instead of every 15 s, so an outage shows quickly.
  const socketOptions = { runtimeTesting: { refreshMs: 300 } }
  lifecycle = createIntegrationLifecycle(pool, key, socketOptions)
  const code = opaqueToken()
  const github = await githubFixture()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: key, integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    serverVersion: '0.2.0', extensions: { officialRepository, githubRead: github.read, githubRaw: githubRawFromContents(github.read) },
  })
  await lifecycle.start()
  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({
      method, url: '/api/v1' + path, payload,
      headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) },
    })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookie = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookie(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const otherId = (await body('POST', '/spaces', { name: 'Private Space' }, 201)).id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookie(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))
  const prefix = '/extensions'
  const catalog = prefix + '/catalog'
  const installed = prefix + '/installed'
  const preview = (repository, version, status = 200) =>
    body('GET', catalog + '/release?repository=' + repository + (version ? '&version=' + version : ''), undefined, status)
  function approval(release) {
    const { repository, version, manifestDigest, githubId, commit } = release
    // Installing a release that runs code is the Owner's allowance of what it may reach (ADR-041).
    return { repository, version, manifestDigest, githubId, commit, ...(release.manifest?.runtime ? { allowRuntime: true } : {}) }
  }

  await call('GET', catalog, undefined, 403, editor)
  const curated = await body('GET', catalog)
  assert.equal(curated.officialStatus, 'ready')
  assert.equal(curated.items[0].repository, sampleRepository)
  assert.equal((await preview(sampleRepository)).version, '1.1.0')
  const newer = await preview(sampleRepository, '4.0.0', 422)
  assert.deepEqual([newer.code, newer.needsHaku], ['INCOMPATIBLE_EXTENSION', '0.3.0'])
  const mismatch = await preview(sampleRepository, '3.0.0', 422)
  assert.equal(mismatch.code, 'EXTENSION_ARTIFACT_MISMATCH')
  assert.equal(mismatch.artifact.path, 'storage.widget.json')
  assert.equal(mismatch.artifact.expectedSha256, '0'.repeat(64))
  assert.match(mismatch.artifact.receivedSha256, /^[a-f0-9]{64}$/)

  // Releases newest first with a manifest-only compatibility check (K11): drafts and other tags are skipped, a tag
  // without a manifest is invalid, and the newest compatible release excludes prereleases.
  const releases = repository => prefix + '/releases?repository=' + repository
  await call('GET', releases(sampleRepository), undefined, 403, editor)
  const listedReleases = await body('GET', releases(sampleRepository))
  assert.deepEqual(listedReleases.items.map(item => [item.version, item.compatibility, item.prerelease, item.needsHaku]), [
    ['4.0.0', 'incompatible', false, '0.3.0'], ['3.1.0-rc.1', 'compatible', true, null], ['3.0.0', 'compatible', false, null],
    ['2.1.0', 'compatible', false, null], ['2.0.1', 'compatible', false, null], ['2.0.0', 'compatible', false, null], ['1.1.0', 'compatible', false, null],
    ['1.0.0', 'compatible', false, null], ['0.9.0', 'invalid', false, null],
  ])
  assert.equal(listedReleases.latestCompatible, '3.0.0')
  const readsBefore = github.reads
  assert.deepEqual(await body('GET', releases(sampleRepository)), listedReleases)
  assert.equal(github.reads, readsBefore, 'A listed repository is served from the cache.')
  assert.equal((await body('GET', releases(customRepository), undefined, 404)).code, 'EXTENSION_SOURCE_NOT_REGISTERED')
  await call('POST', prefix + '/sources', { url: 'https://github.com.evil.test/' + customRepository }, 400)
  const custom = await body('POST', prefix + '/sources', { url: 'https://github.com/' + customRepository }, 201)
  github.failing.add('/repos/' + customRepository + '/contents/haku-extension.json?ref=v1.1.0')
  assert.deepEqual((await body('GET', releases(customRepository))).items.map(item => item.compatibility), ['unknown', 'compatible'])
  github.failing.clear()
  assert.deepEqual((await body('GET', releases(customRepository))).items.map(item => item.compatibility), ['compatible', 'compatible'])
  // Without a version, a repository the Owner added offers its newest compatible stable release.
  assert.equal((await preview(customRepository)).version, '1.1.0')
  assert.equal((await preview(customRepository, '1.1.0')).widgets.length, 0)

  for (const [repository, runsCode] of [[widgetRepository, false], [moduleRepository, true]]) {
    const source = await body('POST', prefix + '/sources', { url: 'https://github.com/' + repository }, 201)
    const inspected = await preview(repository, '1.0.0')
    assert.equal(Boolean(inspected.manifest.runtime), runsCode)
    if (runsCode) {
      // JSON connectors were retired (HAK-235): a release that still ships one is an invalid manifest.
      assert.equal((await preview(repository, '0.9.0', 422)).code, 'INVALID_EXTENSION_MANIFEST')
    }
    const extension = (await body('POST', installed, approval(inspected), 201)).extension
    const ownPath = installed + '/' + extension.id
    await call('DELETE', ownPath, undefined, 204)
    const reinstalled = (await body('POST', installed, approval(inspected), 201)).extension
    assert.equal(reinstalled.id, extension.id)
    await call('DELETE', ownPath, undefined, 204)
    await call('DELETE', prefix + '/sources/' + source.id, undefined, 204)
  }

  const first = await preview(sampleRepository, '1.0.0')
  assert.equal(first.origin, 'official')
  await call('POST', installed, approval(first), 403, editor)
  github.sameNameId = 94
  assert.equal((await body('POST', installed, approval(first), 409)).code, 'EXTENSION_SOURCE_CHANGED')
  github.sameNameId = 91
  const initial = await body('POST', installed, approval(first), 201)
  const packageId = initial.extension.id
  const path = installed + '/' + packageId
  assert.equal(initial.extension.activeVersion, '1.0.0')
  assert.equal(initial.extension.origin, 'official')
  // An official extension follows the catalog's pin (1.1.0), not the newest compatible release (3.0.0 is listed).
  assert.equal((await body('GET', path + '/update')).update.version, '1.1.0')
  await call('GET', path + '/release', undefined, 400)
  const fromOther = await preview(customRepository, '1.0.0')
  assert.equal((await body('POST', installed, approval(fromOther), 409)).code, 'EXTENSION_SOURCE_CONFLICT')
  const bundleWidget = (await body('GET', '/widgets?limit=1000', undefined, 200, editor)).items.find(item => item.key === 'example.metrics.storage')
  assert.ok(bundleWidget)
  await call('DELETE', '/widgets/' + bundleWidget.id, undefined, 409)
  await call('DELETE', prefix + '/sources/' + custom.id, undefined, 204)

  const address = Object.values(networkInterfaces()).flat().find(item =>
    item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
  assert.ok(address, 'A LAN address is required for the private-provider fixture.')
  fixture = createMetricsFixture({ token: credential })
  const server = fixture.server
  server.listen(0, address)
  await once(server, 'listening')
  // The sample's module reads the address the Owner typed, with the token only for that address.
  const metricsAddress = 'http://' + address + ':' + server.address().port + '/metrics'
  const config = { name: 'Storage fixture', kind: 'extension', endpoint: 'haku-runtime://example.metrics', extensionId: packageId,
    settings: { address: metricsAddress, token: credential } }
  const probe = async input => (await body('POST', '/integrations/test', input)).result
  assert.notEqual(await probe({ ...config, settings: { ...config.settings, address: 'http://127.0.0.1:' + server.address().port + '/metrics' } }), 'ready')
  assert.notEqual(await probe({ ...config, settings: { ...config.settings, token: 'wrong' } }), 'ready')
  fixture.state.status = 302
  assert.notEqual(await probe(config), 'ready')
  fixture.state.status = 200
  assert.equal(await probe(config), 'ready')
  await call('POST', '/integrations', config, 403, editor)
  const enrolled = await call('POST', '/integrations', config, 201)
  assert.ok(!enrolled.body.includes(credential))
  const provider = '/integrations/' + enrolled.json().id
  // Adding without a name names the connection after the extension; a failed test says why.
  const { name: _name, ...unnamed } = config
  assert.ok((await body('POST', '/integrations', { ...unnamed, settings: { ...config.settings, token: 'wrong' } }, 422)).testResult)
  const named = await body('POST', '/integrations', unnamed, 201)
  assert.equal(named.name, 'Sample storage metrics')
  await call('DELETE', '/integrations/' + named.id, undefined, 204)
  const resources = () => body('GET', provider + '/resources')
  const resource = await waitFor(async () => (await resources()).items.find(item => item.label === 'Media disk' && item.availability === 'ready'))
  assert.ok((await body('GET', '/spaces/' + spaceId + '/resources?capability=' + resource.capabilities[0], undefined, 200, editor))
    .items.some(item => item.id === resource.id))
  // The live editor asks for current reports, which carry the observed value per capability.
  const live = (await body('GET', '/spaces/' + spaceId + '/resources?values=true', undefined, 200, editor)).items.find(item => item.id === resource.id)
  assert.ok(live.values[resource.capabilities[0]] && typeof live.values[resource.capabilities[0]] === 'object')
  assert.equal((await body('GET', '/spaces/' + spaceId + '/resources', undefined, 200, editor)).items.find(item => item.id === resource.id).values, undefined)
  await call('GET', '/spaces/' + otherId + '/resources', undefined, 404, editor)
  await call('GET', provider + '/resources', undefined, 403, editor)
  // History (HAK-211): this module offers none, so a request says why; an editor of another Space can't ask.
  const history = '/resource-history/' + resource.id + '?kind=sample&window=6h&resolution=raw&maxItems=40'
  assert.equal((await body('GET', '/owner' + history, undefined, 422)).code, 'HISTORY_KIND')
  assert.equal((await body('GET', '/spaces/' + spaceId + history, undefined, 422, editor)).code, 'HISTORY_KIND')
  await call('GET', '/spaces/' + otherId + history, undefined, 404, editor)
  await call('GET', '/owner' + history.replace('maxItems=40', 'maxItems=0'), undefined, 400)
  await call('GET', '/owner' + history, undefined, 403, editor)
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Metrics screen' }, 201)
  const displayPath = '/displays/' + display.id
  const draft = await body('GET', displayPath + '/draft', undefined, 200, editor)
  const instanceId = randomUUID()
  const home = draft.configuration.pages[0]
  home.widgets.push({ id: instanceId, definitionId: bundleWidget.id, settings: {}, bindings: { metric: resource.id } })
  home.layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 2, rows: 2 })
  await call('PUT', displayPath + '/draft', { expectedVersion: 0, configuration: draft.configuration }, 200, editor)
  const published = await body('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 201, editor)
  const pair = async () => {
    return cookie(await pairDisplay(app, { origin, ownerCookie, displayId: display.id }))
  }
  let pairing = await pair()
  assert.equal((await body('GET', '/runtime' + history, undefined, 422, pairing)).code, 'HISTORY_KIND', 'a display reads what it binds')
  await call('GET', '/runtime/resource-history/' + randomUUID() + '?kind=sample&window=6h&resolution=raw&maxItems=40', undefined, 404, pairing)
  async function snapshot() {
    const { activeRevisionId } = await body('GET', displayPath)
    return v1RuntimeSnapshotSchema.parse(await body('GET', '/runtime/snapshot?revisionId=' + activeRevisionId, undefined, 200, pairing))
  }
  async function expectBinding(version, value) {
    return waitFor(async () => {
      const live = await snapshot()
      // The display also carries the built-in Now playing cover's definition (HAK-417).
      const definition = live.definitions.find(item => item.definitionId === bundleWidget.id)
      if (live.widgets[0].inputs.metric.availability !== 'ready' || definition?.package.release !== version) return false
      if (live.widgets[0].inputs.metric.value?.value !== value) return false
      assert.deepEqual(live.widgets[0].availableActions, [])
      assert.equal(live.widgets[0].instanceId, instanceId)
      assert.equal(live.configuration.pages[0].widgets[0].bindings.metric, resource.id)
      assert.deepEqual(live.widgets[0].inputs.metric.value, { value, unit: 'GiB' })
      return live.revisionId
    })
  }
  assert.equal(await expectBinding('1.0.0', 2), published.id)
  assert.deepEqual((await body('GET', path + '/impact')).displayIds, [display.id])
  async function update(version, expectStatus = 200) {
    const staged = await body('GET', path + '/release?version=' + version)
    const { repository: _, ...approved } = approval(staged)
    return body('PUT', path + '/release', { ...approved, expectedVersion: '1.0.0' }, expectStatus)
  }
  // 2.0.1 drops the placed size and changes the code: the display couldn't stay on the old code, so it's refused (HAK-512) unless the Owner agrees to lose the widget (HAK-659).
  const blocked = await update('2.0.1', 409)
  assert.deepEqual([blocked.code, blocked.affectedDisplayIds], ['EXTENSION_UPDATE_BLOCKED', [display.id]])
  const losses = async version => (await body('GET', path + '/update-impact?version=' + version)).displays.map(({ id, widgets, photos }) => [id, widgets.length, photos])
  assert.deepEqual(await losses('2.0.1'), [[display.id, 1, false]])
  // With the same code the display can stay on the old widget, so nothing goes.
  assert.deepEqual(await losses('2.0.0'), [])
  assert.equal((await body('GET', installed)).items[0].activeVersion, '1.0.0')
  // 2.0.0 drops the placed size with the same code. The update still applies; the display keeps its revision on 1.0.0 (HAK-463).
  const partial = await update('2.0.0')
  assert.deepEqual(partial.heldDisplayIds, [display.id])
  assert.deepEqual(partial.affectedDisplayIds, [])
  assert.equal(await expectBinding('1.0.0', 2), published.id)
  assert.equal((await body('POST', path + '/rollback', { expectedVersion: '2.0.0' })).extension.activeVersion, '1.0.0')
  await expectBinding('1.0.0', 2)
  const staged = await body('GET', path + '/release?version=1.1.0')
  // 1.1.0 asks for nothing 1.0.0 didn't, so it applies without asking again (HAK-213).
  assert.deepEqual(staged.runtimeWidening, [])
  const { repository: _, allowRuntime: _allow, ...approved } = approval(staged)
  const changes = await Promise.all(Array.from({ length: 2 }, () => app.inject({
    method: 'PUT', url: '/api/v1' + path + '/release', headers: { cookie: ownerCookie, origin },
    payload: { ...approved, expectedVersion: '1.0.0' },
  })))
  assert.deepEqual(changes.map(change => change.statusCode).sort(), [200, 409], changes.map(change => change.body).join('\n'))
  // The new release's code reads another field, and the binding keeps its resource.
  const updatedRevision = await expectBinding('1.1.0', 3)
  assert.equal((await body('GET', path + '/update')).update, null, 'The pinned release is current.')
  assert.notEqual(updatedRevision, published.id)
  assert.equal((await resources()).items.find(item => item.label === 'Media disk').id, resource.id)
  const volumes = fixture.state.volumes
  fixture.state.volumes = [{ ...volumes[0], availableBytes: 6 * 2 ** 30 }, volumes[1]]
  assert.equal(await expectBinding('1.1.0', 6), updatedRevision)

  // An outage leaves the last value stale until the endpoint answers again.
  fixture.state.status = 503
  await waitFor(async () => (await snapshot()).widgets[0].inputs.metric.availability === 'stale')
  fixture.state.status = 200
  fixture.state.volumes = volumes
  await expectBinding('1.1.0', 3)
  github.available = false
  assert.equal((await body('GET', installed)).items[0].activeVersion, '1.1.0')
  // What was read before still shows (HAK-774), but installing reads GitHub.
  const { repository: _repository, ...seen } = approval(await body('GET', path + '/release?version=1.1.0'))
  await call('PUT', path + '/release', { ...seen, expectedVersion: '1.1.0' }, 503)
  assert.equal((await body('POST', path + '/rollback', { expectedVersion: '1.1.0' })).extension.activeVersion, '1.0.0')
  await expectBinding('1.0.0', 2)
  // Rolling back keeps the resource identities, so the binding still points at the same disk.
  assert.ok((await body('GET', '/spaces/' + spaceId + '/resources', undefined, 200, editor)).items.some(item => item.id === resource.id))

  assert.ok(!(await call('GET', provider + '/connection')).body.includes(credential))
  await lifecycle.close()
  await app.close()
  const recovery = await acquireV1Database(migrationUrl, 'migrate', () => {})
  try { await invalidateV1RestoredAccess(recovery.client) }
  finally { await recovery.close() }
  lifecycle = createIntegrationLifecycle(pool, key, socketOptions)
  app = createV1App(() => true, false, { pool, origin, cursorKey: key, integrations: lifecycle })
  await lifecycle.start()
  ownerCookie = cookie(await call('POST', '/auth/session', { username: 'Owner', password }, 200, ''))
  // A restore forgets the connection's secrets: it stays off until the Owner enters them again.
  assert.equal((await body('GET', provider)).enabled, false)
  assert.equal((await body('GET', path)).extension.activeVersion, '1.0.0')
  assert.equal((await body('PUT', provider + '/enabled', { enabled: true }, 409)).code, 'INTEGRATION_CREDENTIAL_REQUIRED')
  await call('GET', '/runtime/session', undefined, 410, pairing)
  pairing = await pair()
  assert.equal((await snapshot()).configuration.pages[0].widgets[0].bindings.metric, resource.id)
  assert.equal((await snapshot()).widgets[0].inputs.metric.availability, 'unavailable')
  const { extensionId: _extension, ...edit } = config
  assert.equal((await body('PUT', provider, edit)).enabled, false)
  await call('PUT', provider + '/enabled', { enabled: true })
  await expectBinding('1.0.0', 2)

  // Removing it takes the widget off the display and ends the connection, live (HAK-643).
  const signedIn = cookie(await call('POST', '/auth/session', { username: 'Editor', password }, 200, ''))
  await call('GET', path + '/removal', undefined, 403, signedIn)
  const removal = await body('GET', path + '/removal')
  assert.deepEqual(removal, { connections: [{ id: enrolled.json().id, name: config.name }],
    displays: [{ id: display.id, name: 'Metrics screen', widgetCount: 1, complicationCount: 0, photoBackground: false }] })
  await call('DELETE', path, undefined, 403, signedIn)
  await call('DELETE', path, undefined, 204)
  assert.deepEqual((await snapshot()).configuration.pages[0].widgets, [])
  assert.deepEqual((await body('GET', displayPath + '/draft', undefined, 200, signedIn)).configuration.pages[0].widgets, [])
  await call('GET', provider, undefined, 404)
  assert.deepEqual((await body('GET', installed)).items, [])
})

test('migration 0056 refuses old-form extension packages and re-seeds the built-ins on a clean database', { skip: !database }, async t => {
  const suffix = randomBytes(5).toString('hex')
  const names = ['haku_declared_' + suffix, 'haku_declared_old_' + suffix, 'haku_declared_rev_' + suffix]
  const role = 'haku_declared_serve_' + suffix
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      for (const name of names) await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${role}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE ROLE ${role} LOGIN`)
  const all = await readV1Migrations()
  const before = all.filter(migration => migration.name < '0056_')
  const migrations = all.filter(migration => migration.name < '0057_')
  assert.equal(migrations.length, before.length + 1)

  async function open(name) {
    await admin.query(`CREATE DATABASE ${name}`)
    const target = new URL(database)
    target.pathname = '/' + name
    const { client, close } = await acquireV1Database(target.href, 'migrate', () => undefined)
    t.after(close)
    return client
  }

  const clean = await open(names[0])
  await migrateV1Schema(clean, before, role)
  await migrateV1Schema(clean, migrations, role)
  const { rows: [{ count }] } = await clean.query("SELECT count(*)::int AS count FROM haku_v1.widget_versions WHERE artifact ? 'settingDefaults'")
  assert.equal(count, 0)
  const { rows: stale } = await clean.query(`SELECT d.key FROM haku_v1.widget_definitions d
    JOIN haku_v1.widget_versions v ON v.definition_id = d.id AND v.id = d.active_version_id
    WHERE d.key LIKE 'haku.%' AND NOT v.artifact ? 'settings'`)
  assert.deepEqual(stale, [])

  // A published revision that points at a built-in's old version follows the re-seed and still loads.
  const published = await open(names[2])
  await migrateV1Schema(published, before, role)
  const lightId = '70279dd1-697d-4d90-a96c-ae7ed2921e64'
  const { rows: [{ active_version_id: oldVersion }] } = await published.query('SELECT active_version_id FROM haku_v1.widget_definitions WHERE id = $1', [lightId])
  const [space, display, revision, instance] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  await published.query("INSERT INTO haku_v1.spaces (id, name) VALUES ($1, 'Home')", [space])
  await published.query("INSERT INTO haku_v1.displays (id, space_id, name) VALUES ($1, $2, 'Kitchen')", [display, space])
  await published.query("INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document) VALUES ($1, $2, 1, '{}')", [display, revision])
  await published.query('INSERT INTO haku_v1.display_revision_widgets (display_id, revision_id, instance_id, definition_id, version_id) VALUES ($1, $2, $3, $4, $5)',
    [display, revision, instance, lightId, oldVersion])
  await migrateV1Schema(published, migrations, role)
  const { rows: [repointed] } = await published.query(`SELECT w.version_id, d.active_version_id, v.artifact ? 'settings' AS declared
    FROM haku_v1.display_revision_widgets w
    JOIN haku_v1.widget_definitions d ON d.id = w.definition_id
    JOIN haku_v1.widget_versions v ON v.definition_id = w.definition_id AND v.id = w.version_id
    WHERE w.instance_id = $1`, [instance])
  assert.notEqual(repointed.version_id, oldVersion)
  assert.equal(repointed.version_id, repointed.active_version_id)
  assert.equal(repointed.declared, true)

  const old = await open(names[1])
  await migrateV1Schema(old, before, role)
  const definition = randomUUID()
  await old.query("INSERT INTO haku_v1.widget_definitions (id, key) VALUES ($1, 'example.old.widget')", [definition])
  await old.query(`INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
    VALUES ($1, $2, '1.0.0', $3, $4)`, [definition, randomUUID(), '0'.repeat(64),
    JSON.stringify({ formatVersion: 2, key: 'example.old.widget', release: '1.0.0', settingDefaults: { label: 'Old' } })])
  await assert.rejects(migrateV1Schema(old, migrations, role),
    /This database holds imported or extension widgets with settingDefaults\. Reset it before upgrading to declared settings\./)
})

test('migration 0096 retires JSON connections and drops connectors from installed releases (HAK-235)', { skip: !database }, async t => {
  const suffix = randomBytes(5).toString('hex')
  const name = 'haku_json_retired_' + suffix
  const role = 'haku_json_retired_serve_' + suffix
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${role}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE ROLE ${role} LOGIN`)
  await admin.query(`CREATE DATABASE ${name}`)
  const target = new URL(database)
  target.pathname = '/' + name
  const { client, close } = await acquireV1Database(target.href, 'migrate', () => undefined)
  t.after(close)
  const all = await readV1Migrations()
  await migrateV1Schema(client, all.filter(migration => migration.name < '0096_'), role)

  const [extension, json, resource] = [randomUUID(), randomUUID(), randomUUID()]
  const manifest = { formatVersion: 1, id: 'example.metrics', title: 'Sample storage metrics', repository: 'example-public/haku-sample-metrics',
    version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [], connector: { path: 'metrics.connector.json', sha256: 'd'.repeat(64) } }
  await client.query(`INSERT INTO haku_v1.extensions (id, package_key, repository, github_id, curated) VALUES ($1, 'example.metrics', $2, '91', true)`,
    [extension, manifest.repository])
  await client.query(`INSERT INTO haku_v1.extension_releases (extension_id, version, commit_sha, manifest_digest, manifest, connector)
    VALUES ($1, '1.0.0', $2, $3, $4, '{"kind":"http-json"}')`, [extension, 'a'.repeat(40), 'b'.repeat(64), manifest])
  await client.query(`UPDATE haku_v1.extensions SET active_version = '1.0.0' WHERE id = $1`, [extension])
  await client.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id, extension_id, allow_private_endpoint)
    VALUES ($1, 'Storage', 'http-json', 'http://192.168.1.20:8780/metrics', 'v1.sealed', $2, $3, true)`, [json, randomUUID(), extension])
  await client.query(`INSERT INTO haku_v1.resources (id, integration_id, external_key, label, capabilities) VALUES ($1, $2, 'media', 'Media disk', '{sensor.number.v1}')`,
    [resource, json])

  await migrateV1Schema(client, all, role)
  const { rows: [retired] } = await client.query('SELECT enabled, retired_at IS NOT NULL AS retired, secret_envelope FROM haku_v1.integrations WHERE id = $1', [json])
  assert.deepEqual(retired, { enabled: false, retired: true, secret_envelope: null })
  assert.equal((await client.query('SELECT retired_at IS NOT NULL AS retired FROM haku_v1.resources WHERE id = $1', [resource])).rows[0].retired, true)
  const { rows: [release] } = await client.query('SELECT manifest FROM haku_v1.extension_releases WHERE extension_id = $1', [extension])
  assert.equal('connector' in release.manifest, false)
  const columns = await client.query(`SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'haku_v1' AND column_name IN ('connector', 'allow_private_endpoint')`)
  assert.deepEqual(columns.rows, [])
  // A new JSON connection can't be made any more.
  await assert.rejects(client.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id, extension_id)
    VALUES ($1, 'Storage', 'http-json', 'http://192.168.1.20:8780/metrics', 'v1.sealed', $2, $3)`, [randomUUID(), randomUUID(), extension]), /integration_kind/)
})

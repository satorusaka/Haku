import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import { createMetricsFixture } from '../../../examples/http-json-metrics/provider.mjs'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '../src/v1/modules/extensions/release.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { invalidateV1RestoredAccess } from '../src/v1/restore.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const sampleRepository = 'example-public/haku-sample-metrics'
const curatedRepository = 'example-public/haku-catalog'
const customRepository = 'example-public/another-repo'
const widgetRepository = 'example-public/widget-only'
const connectorRepository = 'example-public/connector-only'
const sample = new URL('../../../examples/http-json-metrics/', import.meta.url)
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
  assert.fail('The expected connector observation or status was not reached.')
}

async function githubFixture() {
  const files = new Map()
  const tags = new Map()
  const listed = new Map()
  const failing = new Set()
  let reads = 0
  let available = true
  let sameNameId = 91
  const base = JSON.parse(await sampleFile('releases/1.0.0/haku-extension.json'))
  const sourceWidget = JSON.parse(await sampleFile('releases/1.0.0/storage.widget.json'))
  const sourceConnector = JSON.parse(await sampleFile('releases/1.0.0/metrics.connector.json'))

  function list(repository, version, { prerelease = false, draft = false } = {}) {
    const releases = listed.get(repository) ?? []
    releases.push({ tag_name: 'v' + version, draft, prerelease, published_at: '2026-11-' + String(10 + releases.length) + 'T09:00:00Z' })
    listed.set(repository, releases)
  }

  function release(repository, version, widget, connector,
    { invalidDigest = false, annotated = false, id = base.id, serverMajor, prerelease, draft } = {}) {
    const sha = randomBytes(20).toString('hex')
    const manifest = { ...base, id, repository, version, widgets: [], ...(serverMajor ? { compatibility: { serverMajor } } : {}) }
    if (widget) {
      const bytes = jsonBytes(widget)
      manifest.widgets.push({ path: 'storage.widget.json', sha256: invalidDigest ? '0'.repeat(64) : sha256(bytes) })
      files.set(repository + '/storage.widget.json?ref=' + sha, fromFile(bytes))
    }
    if (connector) {
      const bytes = jsonBytes(connector)
      manifest.connector = { path: 'metrics.connector.json', sha256: sha256(bytes) }
      files.set(repository + '/metrics.connector.json?ref=' + sha, fromFile(bytes))
    } else delete manifest.connector
    files.set(repository + '/haku-extension.json?ref=' + sha, fromFile(jsonBytes(manifest)))
    files.set(repository + '/haku-extension.json?ref=v' + version, fromFile(jsonBytes(manifest)))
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

  release(sampleRepository, '1.0.0', sourceWidget, sourceConnector, { annotated: true })
  release(sampleRepository, '1.1.0', JSON.parse(await sampleFile('releases/1.1.0/storage.widget.json')),
    JSON.parse(await sampleFile('releases/1.1.0/metrics.connector.json')))
  release(sampleRepository, '2.0.0', { ...sourceWidget, release: '2.0.0', layouts: [{ ...sourceWidget.layouts[0], footprint: '3x2' }] }, sourceConnector)
  release(sampleRepository, '2.1.0', sourceWidget, { ...sourceConnector, mapping: { ...sourceConnector.mapping, key: ['label'] } })
  release(sampleRepository, '3.0.0', sourceWidget, sourceConnector, { invalidDigest: true })
  release(sampleRepository, '3.1.0-rc.1', sourceWidget, sourceConnector, { prerelease: true })
  release(sampleRepository, '4.0.0', sourceWidget, sourceConnector, { serverMajor: 2 })
  release(sampleRepository, '5.0.0', sourceWidget, sourceConnector, { draft: true })
  list(sampleRepository, '0.9.0')
  listed.get(sampleRepository).push({ tag_name: 'nightly', draft: false, prerelease: true, published_at: null })
  release(customRepository, '1.0.0', sourceWidget, undefined)
  release(customRepository, '1.1.0', undefined, sourceConnector)
  release(widgetRepository, '1.0.0', { ...sourceWidget, key: 'example.widget.storage' }, undefined, { id: 'example.widget' })
  release(connectorRepository, '1.0.0', undefined, sourceConnector, { id: 'example.connector' })
  files.set(curatedRepository + '/haku-catalog.json?ref=main', fromFile(await sampleFile('haku-catalog.json')))

  return {
    set available(value) { available = value },
    set sameNameId(value) { sameNameId = value },
    get reads() { return reads },
    failing,
    async read(path) {
      reads++
      if (!available || failing.has(path)) throw new HttpReadError('unreachable')
      const [, repo, tail] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(path)
      const repoIds = { [sampleRepository]: sameNameId, [curatedRepository]: 92, [customRepository]: 93,
        [widgetRepository]: 94, [connectorRepository]: 95 }
      if (!tail && Object.hasOwn(repoIds, repo)) return { id: repoIds[repo], full_name: repo, private: false, default_branch: 'main' }
      if (tail === '/releases/latest') return { tag_name: 'v1.0.0', draft: false }
      if (tail === '/releases?per_page=10') return listed.get(repo) ?? []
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
  const key = randomBytes(32)
  lifecycle = createIntegrationLifecycle(pool, key)
  const code = opaqueToken()
  const github = await githubFixture()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: key, integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    extensions: { curatedRepository, githubRead: github.read },
  })
  await lifecycle.start()
  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({
      method, url: '/api/v1' + path, payload,
      headers: { origin, ...(cookie ? { cookie } : {}) },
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
    return { repository, version, manifestDigest, githubId, commit }
  }

  await call('GET', catalog, undefined, 403, editor)
  const curated = await body('GET', catalog)
  assert.equal(curated.curatedStatus, 'ready')
  assert.equal(curated.items[0].repository, sampleRepository)
  assert.equal((await preview(sampleRepository)).version, '1.1.0')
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
  assert.deepEqual(listedReleases.items.map(item => [item.version, item.compatibility, item.prerelease, item.serverMajor]), [
    ['4.0.0', 'incompatible', false, 2], ['3.1.0-rc.1', 'compatible', true, 1], ['3.0.0', 'compatible', false, 1],
    ['2.1.0', 'compatible', false, 1], ['2.0.0', 'compatible', false, 1], ['1.1.0', 'compatible', false, 1],
    ['1.0.0', 'compatible', false, 1], ['0.9.0', 'invalid', false, null],
  ])
  assert.equal(listedReleases.latestCompatible, '3.0.0')
  const readsBefore = github.reads
  assert.deepEqual(await body('GET', releases(sampleRepository)), listedReleases)
  assert.equal(github.reads, readsBefore, 'A listed repository is served from the cache.')
  assert.equal((await body('GET', releases(customRepository), undefined, 404)).code, 'EXTENSION_SOURCE_NOT_REGISTERED')
  await call('POST', prefix + '/sources', { url: 'https://github.com.evil.test/' + customRepository }, 400)
  const custom = await body('POST', prefix + '/sources', { url: 'https://github.com/' + customRepository }, 201)
  assert.equal((await preview(customRepository)).hasConnector, false)
  github.failing.add('/repos/' + customRepository + '/contents/haku-extension.json?ref=v1.1.0')
  assert.deepEqual((await body('GET', releases(customRepository))).items.map(item => item.compatibility), ['unknown', 'compatible'])
  github.failing.clear()
  assert.deepEqual((await body('GET', releases(customRepository))).items.map(item => item.compatibility), ['compatible', 'compatible'])
  assert.equal((await preview(customRepository, '1.1.0')).widgets.length, 0)

  for (const [repository, expectedConnector] of [[widgetRepository, false], [connectorRepository, true]]) {
    const source = await body('POST', prefix + '/sources', { url: 'https://github.com/' + repository }, 201)
    const inspected = await preview(repository, '1.0.0')
    assert.equal(inspected.hasConnector, expectedConnector)
    const extension = (await body('POST', installed, approval(inspected), 201)).extension
    const ownPath = installed + '/' + extension.id
    if (!expectedConnector) {
      await call('POST', ownPath + '/connections/test', { name: 'Fixture', endpoint: 'https://provider.example/metrics' }, 422)
    }
    await call('DELETE', ownPath, undefined, 204)
    const reinstalled = (await body('POST', installed, approval(inspected), 201)).extension
    assert.equal(reinstalled.id, extension.id)
    await call('DELETE', ownPath, undefined, 204)
    await call('DELETE', prefix + '/sources/' + source.id, undefined, 204)
  }

  const first = await preview(sampleRepository, '1.0.0')
  assert.equal(first.curated, true)
  await call('POST', installed, approval(first), 403, editor)
  github.sameNameId = 94
  assert.equal((await body('POST', installed, approval(first), 409)).code, 'EXTENSION_SOURCE_CHANGED')
  github.sameNameId = 91
  const initial = await body('POST', installed, approval(first), 201)
  const packageId = initial.extension.id
  const path = installed + '/' + packageId
  assert.equal(initial.extension.activeVersion, '1.0.0')
  assert.equal(initial.extension.curated, true)
  const fromOther = await preview(customRepository, '1.0.0')
  assert.equal((await body('POST', installed, approval(fromOther), 409)).code, 'EXTENSION_SOURCE_CONFLICT')
  const bundleWidget = (await body('GET', '/widgets', undefined, 200, editor)).items.find(item => item.key === 'example.metrics.storage')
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
  const config = { name: 'Storage fixture', endpoint: 'http://' + address + ':' + server.address().port + '/metrics',
    token: credential, allowPrivateEndpoint: true }
  const probe = path + '/connections/test'
  assert.equal((await body('POST', probe, { ...config, endpoint: 'http://127.0.0.1:12345/metrics' })).result, 'restrictedEndpoint')
  assert.equal((await body('POST', probe, { ...config, allowPrivateEndpoint: false })).result, 'restrictedEndpoint')
  assert.equal((await body('POST', probe, { ...config, token: 'wrong' })).result, 'invalidCredentials')
  fixture.state.status = 302
  assert.equal((await body('POST', probe, config)).result, 'unreachable')
  fixture.state.status = 200
  assert.deepEqual(await body('POST', probe, config), { result: 'ready', resourceCount: 2, preview: [
    { key: 'media', label: 'Media disk', value: 2, unit: 'GiB' }, { key: 'archive', label: 'Archive disk', value: 4, unit: 'GiB' },
  ] })
  assert.deepEqual((await body('POST', probe, { ...config, token: 'wrong' })).preview, [])
  const volumes = fixture.state.volumes
  fixture.state.volumes = [volumes[0], volumes[0]]
  assert.equal((await body('POST', probe, config)).result, 'incompatible')
  fixture.state.volumes = volumes
  await call('POST', path + '/connections', config, 403, editor)
  const enrolled = await call('POST', path + '/connections', config, 201)
  assert.ok(!enrolled.body.includes(credential))
  const provider = '/integrations/' + enrolled.json().id
  const configured = path + '/connections/' + enrolled.json().id
  // Editing without a token keeps the stored one: the fixture rejects requests without it, so the save-time test proves it.
  const { token: _token, ...withoutToken } = config
  assert.equal((await body('PUT', configured, { ...withoutToken, name: 'Storage fixture renamed' })).name, 'Storage fixture renamed')
  const refused = await body('PUT', configured, { ...config, token: 'wrong' }, 422)
  assert.deepEqual([refused.code, refused.testResult], ['CONNECTOR_TEST_FAILED', 'invalidCredentials'])
  // Adding without a name names the connection after what the connector reads; a failed test says why.
  const { name: _name, ...unnamed } = config
  assert.equal((await body('POST', path + '/connections', { ...unnamed, token: 'wrong' }, 422)).testResult, 'invalidCredentials')
  const named = await body('POST', path + '/connections', unnamed, 201)
  assert.equal(named.name, 'Storage')
  await call('DELETE', '/integrations/' + named.id, undefined, 204)
  assert.equal((await body('PUT', configured, { ...withoutToken, name: 'Storage fixture' })).name, 'Storage fixture')
  assert.equal((await body('PUT', provider + '/write-policy', { allowDeviceControl: true }, 409)).code, 'INTEGRATION_READ_ONLY')
  const resources = () => body('GET', provider + '/resources')
  const resource = await waitFor(async () => (await resources()).items.find(item => item.label === 'Media disk' && item.availability === 'ready'))
  // JSON connectors stay read-only, and their resources are available to Editors without a share step (ADR-025).
  assert.equal(enrolled.json().allowDeviceControl, false)
  assert.ok((await body('GET', '/spaces/' + spaceId + '/resources?capability=' + resource.capabilities[0], undefined, 200, editor))
    .items.some(item => item.id === resource.id))
  // The live editor asks for current reports, which carry the observed value per capability.
  const live = (await body('GET', '/spaces/' + spaceId + '/resources?values=true', undefined, 200, editor)).items.find(item => item.id === resource.id)
  assert.ok(live.values[resource.capabilities[0]] && typeof live.values[resource.capabilities[0]] === 'object')
  assert.equal((await body('GET', '/spaces/' + spaceId + '/resources', undefined, 200, editor)).items.find(item => item.id === resource.id).values, undefined)
  await call('GET', '/spaces/' + otherId + '/resources', undefined, 404, editor)
  await call('GET', provider + '/resources', undefined, 403, editor)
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
    const link = await body('POST', displayPath + '/pairing-links', undefined, 201)
    return cookie(await call('POST', '/pairings/redeem', {
      displayId: display.id, code: new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair'),
    }, 201, ''))
  }
  let pairing = await pair()
  async function snapshot() {
    const { activeRevisionId } = await body('GET', displayPath)
    return v1RuntimeSnapshotSchema.parse(await body('GET', '/runtime/snapshot?revisionId=' + activeRevisionId, undefined, 200, pairing))
  }
  async function expectBinding(version, value) {
    return waitFor(async () => {
      const live = await snapshot()
      if (live.widgets[0].inputs.metric.availability !== 'ready') return false
      assert.deepEqual(live.widgets[0].availableActions, [])
      assert.equal(live.widgets[0].instanceId, instanceId)
      assert.equal(live.configuration.pages[0].widgets[0].bindings.metric, resource.id)
      assert.equal(live.definitions[0].definitionId, bundleWidget.id)
      assert.equal(live.definitions[0].package.release, version)
      assert.deepEqual(live.widgets[0].inputs.metric.value, { value, unit: 'GiB' })
      return live.revisionId
    })
  }
  assert.equal(await expectBinding('1.0.0', 2), published.id)
  assert.deepEqual((await body('GET', path + '/impact')).displayIds, [display.id])
  await call('DELETE', path, undefined, 409)
  async function update(version, expectStatus = 200) {
    const staged = await body('GET', path + '/release?version=' + version)
    const { repository: _, ...approved } = approval(staged)
    return body('PUT', path + '/release', { ...approved, expectedVersion: '1.0.0' }, expectStatus)
  }
  assert.equal((await update('2.0.0', 422)).code, 'INCOMPATIBLE_WIDGET_VERSION')
  assert.equal((await update('2.1.0', 409)).code, 'INCOMPATIBLE_CONNECTOR_IDENTITY')
  assert.equal(await expectBinding('1.0.0', 2), published.id)
  const staged = await body('GET', path + '/release?version=1.1.0')
  const { repository: _, ...approved } = approval(staged)
  const changes = await Promise.all(Array.from({ length: 2 }, () => app.inject({
    method: 'PUT', url: '/api/v1' + path + '/release', headers: { cookie: ownerCookie, origin },
    payload: { ...approved, expectedVersion: '1.0.0' },
  })))
  assert.deepEqual(changes.map(change => change.statusCode).sort(), [200, 409], changes.map(change => change.body).join('\n'))
  const updatedRevision = await expectBinding('1.1.0', 3)
  assert.notEqual(updatedRevision, published.id)
  assert.equal((await resources()).items.find(item => item.label === 'Media disk').id, resource.id)
  fixture.state.volumes = [{ ...volumes[0], label: 'Media disk renamed', availableBytes: 6 * 2 ** 30 }, volumes[1]]
  await waitFor(async () => (await snapshot()).widgets[0].inputs.metric.value?.value === 6)
  assert.equal(await expectBinding('1.1.0', 6), updatedRevision)
  assert.equal((await resources()).items.find(item => item.label === 'Media disk renamed').id, resource.id)

  fixture.state.status = 503
  await waitFor(async () => (await snapshot()).widgets[0].inputs.metric.availability === 'stale')
  fixture.state.status = 200
  fixture.state.volumes = [volumes[0]]
  await expectBinding('1.1.0', 3)
  assert.equal((await resources()).items.find(item => item.label === 'Archive disk').availability, 'retired')
  github.available = false
  assert.equal((await body('GET', installed)).items[0].activeVersion, '1.1.0')
  await call('GET', path + '/release?version=1.1.0', undefined, 503)
  assert.equal((await body('POST', path + '/rollback', { expectedVersion: '1.1.0' })).extension.activeVersion, '1.0.0')
  await expectBinding('1.0.0', 2)
  assert.deepEqual((await body('GET', '/spaces/' + spaceId + '/resources', undefined, 200, editor)).items.map(item => item.id), [resource.id])

  assert.ok(!(await call('GET', configured)).body.includes(credential))
  await lifecycle.close()
  await app.close()
  const recovery = await acquireV1Database(migrationUrl, 'migrate', () => {})
  try { await invalidateV1RestoredAccess(recovery.client) }
  finally { await recovery.close() }
  lifecycle = createIntegrationLifecycle(pool, key)
  app = createV1App(() => true, false, { pool, origin, cursorKey: key, integrations: lifecycle })
  await lifecycle.start()
  ownerCookie = cookie(await call('POST', '/auth/session', { username: 'Owner', password }, 200, ''))
  assert.equal((await body('GET', provider)).enabled, false)
  assert.equal((await body('GET', path)).extension.activeVersion, '1.0.0')
  assert.equal((await body('PUT', provider + '/enabled', { enabled: true }, 409)).code, 'INTEGRATION_CREDENTIAL_REQUIRED')
  await call('GET', '/runtime/session', undefined, 410, pairing)
  pairing = await pair()
  assert.equal((await snapshot()).configuration.pages[0].widgets[0].bindings.metric, resource.id)
  assert.equal((await snapshot()).widgets[0].inputs.metric.availability, 'unavailable')
  assert.equal((await body('PUT', configured, config)).enabled, false)
  await call('PUT', provider + '/enabled', { enabled: true })
  await expectBinding('1.0.0', 2)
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

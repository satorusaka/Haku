// A runtime module through the whole server path (ADR-041): installed extension, connection test, saved connection,
// catalog, reports, the persistent store across a restart, and retirement.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-runtime-store-password'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
const stopPhoto = 'https://api.example.com/stop.png'
const linePhoto = 'https://api.example.com/line.png'
const arrivals = {
  name: 'example.buses.arrivals.v1',
  report: { type: 'object', required: ['stop', 'starts'], properties: { stop: { type: 'string', maxLength: 64 }, starts: { type: 'number' }, lat: { type: 'number' }, photo: { type: 'string', maxLength: 200, format: 'picture' } } },
  actions: {},
}

// Counts its starts in the store, so a restart shows whether the store survived.
const code = `globalThis.__module = {
  catalog: async ctx => {
    const starts = ((await ctx.store.get('starts')) ?? 0) + 1;
    await ctx.store.set('starts', starts);
    await ctx.store.set('token', 'cached-session-token');
    ctx.log('info', 'listed 1 stop');
    return [{ key: '59009', label: 'Stop next door', capabilities: ['example.buses.arrivals.v1'], order: 0 }];
  },
  refresh: async (ctx, keys) => {
    const starts = await ctx.store.get('starts');
    return keys.map(key => ({ key, capability: 'example.buses.arrivals.v1', value: { stop: key, starts, lat: ctx.household?.latitude ?? 0, photo: '${stopPhoto}' } }));
  },
  report: async (ctx, { key, settings }) => ({ stop: settings.line + ' at ' + key, starts: 0, photo: '${linePhoto}' }),
}`

function githubFixture(repository, installed) {
  const files = new Map()
  const bytes = jsonBytes(arrivals)
  const moduleBytes = Buffer.from(code)
  // 1.0.1 asks for nothing new; 1.1.0 adds a host and device control, so updating to it asks again (HAK-213). 1.2.0
  // would send the account key somewhere new, which no release may do to a secret the Owner already entered (HAK-511).
  const base = { network: [{ host: 'api.example.com', purpose: 'Arrivals' }], sendTo: { accountKey: ['api.example.com'] } }
  const transit = { host: 'api.example-transit.net', purpose: 'Service alerts' }
  const runtimes = {
    '1.0.0': base, '1.0.1': base,
    '1.1.0': { ...base, network: [...base.network, transit], actions: true },
    '1.2.0': { ...base, network: [...base.network, transit], actions: true, sendTo: { accountKey: ['api.example.com', transit.host] } },
  }
  for (const [version, extra] of Object.entries(installed ? runtimes : { '1.0.0': {} })) {
    const sha = randomBytes(20).toString('hex')
    const manifest = {
      formatVersion: 1, id: 'example.buses', title: 'Buses', repository, version, compatibility: { serverMajor: 1 },
      widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: sha256(bytes) }],
      connection: { household: true, settings: [{ key: 'accountKey', label: 'Account key', secret: true }] },
      ...(installed ? { runtime: {
        module: { path: 'runtime/module.js', sha256: sha256(moduleBytes) }, refreshSeconds: 15,
        location: { precision: 'precise', purpose: 'Finds the bus stops near home.' }, ...extra,
      } } : {}),
    }
    if (installed) files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(moduleBytes))
    files.set(`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(bytes))
    files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
    files.set(`/repos/${repository}/git/ref/tags/v${version}`, { ref: `refs/tags/v${version}`, object: { type: 'commit', sha } })
  }
  files.set(`/repos/${repository}`, { id: 303, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}


for (const installed of [false, true]) {
test(`a runtime module ${installed ? 'shipped in an installed release' : 'from the development registry'} runs as a saved connection and keeps its store across restarts`, { skip: !database, timeout: 60000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_runtime_store_' + suffix
  const role = 'haku_runtime_store_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    try { await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })

  const key = randomBytes(32)
  const runtimeModules = installed ? undefined : new Map([['buses', { name: 'buses', code, trustedCertificates: {}, runtime: runtimeDeclarationSchema.parse({
    household: 'precise', settings: [{ key: 'accountKey', secret: true }], refreshSeconds: 15,
  }) }]])
  const logged = []
  const log = Object.fromEntries(['debug', 'info', 'warn', 'error'].map(level => [level, (fields, message) => logged.push({ level, message, ...fields })]))
  const options = { runtimeModules, log }
  lifecycle = createIntegrationLifecycle(pool, key, options)
  const repository = 'example-public/buses'
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository, installed)),
  })
  await lifecycle.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password })
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload, ownerCookie)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  async function waitFor(poll) {
    for (let tick = 0; tick < 400; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }

  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const preview = await owner('GET', '/extensions/catalog/release?repository=' + repository + '&version=1.0.0')
  const { version, manifestDigest, githubId, commit } = preview
  const approval = { repository, version, manifestDigest, githubId, commit }
  if (installed) {
    // A release that runs code installs only with the Owner's explicit allowance, which also marks the notice seen.
    assert.equal(preview.codeNoticeSeen, false)
    const refused = await inject('POST', '/extensions/installed', approval, ownerCookie)
    assert.equal(refused.json().code, 'RUNTIME_CONSENT_REQUIRED', refused.body)
  }
  const extension = (await owner('POST', '/extensions/installed', installed ? { ...approval, allowRuntime: true } : approval, 201)).extension
  if (installed) assert.equal((await owner('GET', '/extensions/catalog/release?repository=' + repository + '&version=1.0.0')).codeNoticeSeen, true)
  assert.equal(Boolean(preview.manifest.runtime), installed, 'the install preview shows what the module may do')
  const endpoint = installed ? 'haku-runtime://example.buses' : 'haku-runtime://buses'
  const config = { name: 'Buses', kind: 'extension', endpoint, extensionId: extension.id,
    settings: { accountKey: 'k1' } }

  // An unregistered module fails its test; a registered one passes without keeping anything.
  assert.notEqual((await owner('POST', '/integrations/test', { ...config, endpoint: 'haku-runtime://missing' })).result, 'ready')
  assert.equal((await owner('POST', '/integrations/test', config)).result, 'ready')
  if (installed) {
    // The kill switch refuses installed modules too.
    const off = createIntegrationLifecycle(pool, key, { runtimeDisabled: true })
    const appOff = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: off, extensions: githubExtensions(githubFixture(repository, installed)) })
    const probe = await appOff.inject({ method: 'POST', url: '/api/v1/integrations/test', payload: config, headers: { origin, cookie: ownerCookie } })
    assert.notEqual(probe.json().result, 'ready', probe.body)
    await off.close()
    await appOff.close()
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.runtime_module_store')).rows[0].n, 0, 'a test keeps no store')

  if (!installed) {
    // A module that stops while starting says why, and adding the connection shows it (HAK-363).
    const picky = { name: 'picky', trustedCertificates: {}, runtime: runtimeDeclarationSchema.parse({}),
      code: `globalThis.__module = { catalog: async () => { throw new Error('Set the household location in Haku first.') }, refresh: async () => [] }` }
    runtimeModules.set('picky', picky)
    const tested = await owner('POST', '/integrations/test', { ...config, endpoint: 'haku-runtime://picky' })
    assert.deepEqual([tested.result, tested.message], ['unreachable', 'Set the household location in Haku first.'])
    const refused = await owner('POST', '/integrations', { ...config, endpoint: 'haku-runtime://picky' }, 422)
    assert.deepEqual([refused.code, refused.testResult, refused.testMessage], ['INTEGRATION_TEST_FAILED', 'unreachable', 'Set the household location in Haku first.'])
    runtimeModules.delete('picky')
  }
  await owner('PUT', '/household/location', { label: 'Home', latitude: 1.35214, longitude: 103.81987, timeZone: 'Asia/Singapore' })
  const created = await owner('POST', '/integrations', config, 201)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  const resources = await owner('GET', `/integrations/${created.id}/resources`)
  assert.deepEqual(resources.items.map(item => [item.label, item.order]), [['Stop next door', 0]])

  const report = async () => {
    const { rows: [row] } = await pool.query(`
      SELECT integration.connection_generation AS generation, resource.id AS resource FROM haku_v1.integrations AS integration
      JOIN haku_v1.resources AS resource ON resource.integration_id = integration.id WHERE integration.id = $1`, [created.id])
    return lifecycle.observations.read(created.id, row.generation, row.resource, arrivals.name, true)
  }
  assert.deepEqual((await waitFor(async () => { const state = await report(); return state.value && state })).value, { stop: '59009', starts: 1, lat: 1.35214, photo: stopPhoto })
  // It refreshes every 15 seconds, so its report is fresh for a minute after the next one was due.
  const { performance } = globalThis, elapsed = performance.now.bind(performance)
  const late = t.mock.method(performance, 'now', () => elapsed() + 70_000)
  assert.equal((await report()).availability, 'ready')
  late.mock.restore()

  // An extension's own picture field reaches Studio as a server path, which loads it through the connection.
  const [space] = (await owner('GET', '/spaces')).items
  const [listed] = (await owner('GET', `/spaces/${space.id}/resources?values=true&capability=${arrivals.name}`)).items
  const photo = listed.values[arrivals.name].photo
  assert.match(photo, new RegExp(`^/api/v1/spaces/${space.id}/pictures/${listed.id}\\?v=[0-9a-f]{16}$`))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64')
  const asked = []
  const realPicture = lifecycle.picture
  lifecycle.picture = async (id, at, key, reference) => { asked.push([id, key, reference]); return png }
  const shownPhoto = await inject('GET', photo.slice('/api/v1'.length), undefined, ownerCookie)
  assert.equal((await inject('GET', photo.slice('/api/v1'.length).replace(/v=.*/, 'v=0000000000000000'), undefined, ownerCookie)).statusCode, 404)
  // A widget that passes its settings gets a report of its own (HAK-723), whose pictures load the same way.
  const own = await owner('GET', `/spaces/${space.id}/resource-report/${listed.id}?` + new URLSearchParams({ capability: arrivals.name, settings: '{"line":"Line 7"}' }))
  assert.deepEqual([own.report.stop, own.report.starts], ['Line 7 at 59009', 0])
  assert.notEqual(own.report.photo, photo)
  assert.equal((await inject('GET', own.report.photo.slice('/api/v1'.length), undefined, ownerCookie)).statusCode, 200)
  assert.deepEqual(asked.pop(), [created.id, '59009', linePhoto])
  const refused = async (path, status) => assert.equal((await inject('GET', path, undefined, ownerCookie)).statusCode, status, path)
  await refused(`/spaces/${space.id}/resource-report/${listed.id}?capability=light.power.v1&settings={}`, 404)
  await refused(`/spaces/${space.id}/resource-report/${listed.id}?capability=${arrivals.name}&settings=no`, 400)
  await refused(`/spaces/${randomUUID()}/resource-report/${listed.id}?capability=${arrivals.name}&settings={}`, 404)
  assert.equal((await inject('GET', `/runtime/resource-report/${listed.id}?capability=${arrivals.name}&settings={}`)).statusCode, 401)
  lifecycle.picture = realPicture
  assert.deepEqual([shownPhoto.statusCode, shownPhoto.headers['content-type']], [200, 'image/webp'], shownPhoto.body)
  assert.deepEqual(asked, [[created.id, '59009', stopPhoto]])

  // The Owner's status page reads the live module's counters and its own log lines.
  const status = await owner('GET', `/integrations/${created.id}/runtime`)
  assert.equal(status.running, true)
  assert.equal(status.calls.catalog, 1)
  assert.ok(status.calls.refresh >= 1)
  assert.equal(status.failedCalls, 0)
  assert.ok(status.lastRefreshAt)
  assert.deepEqual(status.logs.map(line => [line.level, line.message]), [['info', 'listed 1 stop']])
  // Haku's own log has them too, with when the connection came up (HAK-757).
  const about = logged.filter(line => line.integrationId === created.id).map(line => [line.level, line.message, line.module])
  for (const expected of [['info', 'listed 1 stop'], ['info', 'Integration connected']]) assert.ok(about.some(line => line[0] === expected[0] && line[1] === expected[1] && line[2]), JSON.stringify(about))
  assert.ok(status.usage === null || status.usage.memoryBytes > 0)

  // The Owner can give a module that asks for a precise location an approximate one; it restarts with it.
  assert.deepEqual(status.location, { asked: 'precise', approximate: false })
  assert.deepEqual(await owner('PUT', `/integrations/${created.id}/runtime/location`, { approximate: true }), { asked: 'precise', approximate: true })
  assert.deepEqual((await waitFor(async () => { const state = await report(); return state.value?.lat === 1.35 && state })).value, { stop: '59009', starts: 2, lat: 1.35, photo: stopPhoto })
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM haku_v1.audit_history WHERE action = 'integration.runtime-location'")).rows[0].n, 1)

  // The Owner can trust a local device's self-signed certificate for this connection, and forget it again.
  const pin = Array.from({ length: 32 }, () => 'AB').join(':')
  assert.deepEqual(status.trustedCertificates, [])
  assert.deepEqual(status.untrustedCertificates, [])
  await owner('PUT', `/integrations/${created.id}/runtime/certificates`, { origin: 'https://192.168.1.40:5001/', fingerprint: pin }, 400)
  await owner('PUT', `/integrations/${created.id}/runtime/certificates`, { origin: 'http://192.168.1.40:5001', fingerprint: pin }, 400)
  assert.deepEqual(await owner('PUT', `/integrations/${created.id}/runtime/certificates`, { origin: 'https://192.168.1.40:5001', fingerprint: pin }),
    { items: [{ origin: 'https://192.168.1.40:5001', fingerprint: pin }] })
  assert.deepEqual((await owner('GET', `/integrations/${created.id}/runtime`)).trustedCertificates, [{ origin: 'https://192.168.1.40:5001', fingerprint: pin }])
  assert.deepEqual(await owner('PUT', `/integrations/${created.id}/runtime/certificates`, { origin: 'https://192.168.1.40:5001', fingerprint: null }), { items: [] })
  assert.equal((await pool.query("SELECT runtime_certificates FROM haku_v1.integrations WHERE id = $1", [created.id])).rows[0].runtime_certificates, null)
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM haku_v1.audit_history WHERE action LIKE 'integration.certificate-%'")).rows[0].n, 2)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')

  // Values are sealed at rest.
  const { rows: stored } = await pool.query('SELECT key, envelope, bytes FROM haku_v1.runtime_module_store WHERE integration_id = $1 ORDER BY key', [created.id])
  assert.deepEqual(stored.map(row => row.key), ['starts', 'token'])
  for (const row of stored) assert.match(row.envelope, /^v1\./)
  assert.equal(stored.some(row => row.envelope.includes('cached-session-token')), false)

  if (!installed) {
    // A runtime module's media artwork loads through the same routes as Home Assistant's (HAK-504).
    const cover = 'https://covers.example.net/album.png'
    runtimeModules.set('player', { name: 'player', trustedCertificates: {}, runtime: runtimeDeclarationSchema.parse({ refreshSeconds: 15 }),
      code: `globalThis.__module = {
        catalog: async () => [{ key: 'kitchen', label: 'Kitchen', capabilities: ['media.playback.v1'] }],
        refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'media.playback.v1', value: { state: 'playing', title: 'Song', artwork: '${cover}',
          supports: { play: true, pause: true, next: true, previous: true, setVolume: false } } })),
      }` })
    const player = await owner('POST', '/integrations', { name: 'Player', kind: 'extension', endpoint: 'haku-runtime://player' }, 201)
    await waitFor(async () => (await owner('GET', `/integrations/${player.id}`)).status === 'ready')
    const [speaker] = (await owner('GET', `/integrations/${player.id}/resources`)).items
    await owner('PUT', `/integrations/${player.id}/resources/${speaker.id}/enabled`, { enabled: true })
    const { rows: [{ generation }] } = await pool.query('SELECT connection_generation AS generation FROM haku_v1.integrations WHERE id = $1', [player.id])
    await waitFor(async () => lifecycle.observations.read(player.id, generation, speaker.id, 'media.playback.v1', true).value)
    const fetched = []
    const realCover = lifecycle.picture
    lifecycle.picture = async (id, at, key, reference) => { fetched.push([id, key, reference]); return png }
    const { pictureVersion } = await import('../src/v1/modules/runtime/pictures.ts')
    const response = await inject('GET', `/owner/pictures/${speaker.id}?v=${pictureVersion(cover)}`, undefined, ownerCookie)
    lifecycle.picture = realCover
    assert.equal(response.statusCode, 200, response.body)
    assert.equal(response.headers['content-type'], 'image/webp')
    assert.deepEqual(fetched, [[player.id, 'kitchen', cover]])
    await owner('DELETE', `/integrations/${player.id}`, undefined, 204)
    runtimeModules.delete('player')
  }

  // A server restart keeps the store.
  const before = (await waitFor(async () => { const state = await report(); return state.value?.starts && state })).value.starts
  await lifecycle.close()
  lifecycle = createIntegrationLifecycle(pool, key, options)
  await lifecycle.start()
  assert.deepEqual((await waitFor(async () => { const state = await report(); return state.value?.starts === before + 1 && state })).value, { stop: '59009', starts: before + 1, lat: 1.35, photo: stopPhoto })

  if (installed) {
    // An update that asks for nothing new applies without asking again (HAK-213).
    const same = await owner('GET', `/extensions/installed/${extension.id}/release?version=1.0.1`)
    assert.deepEqual(same.runtimeWidening, [])
    const pinOf = release => ({ version: release.version, manifestDigest: release.manifestDigest, githubId: release.githubId, commit: release.commit })
    await owner('PUT', `/extensions/installed/${extension.id}/release`, { ...pinOf(same), expectedVersion: '1.0.0' })
    // One that widens lists what's new and needs the Owner's allowance; until then 1.0.1 keeps running.
    const wider = await owner('GET', `/extensions/installed/${extension.id}/release?version=1.1.0`)
    assert.deepEqual(wider.runtimeWidening.map(item => item.kind), ['host', 'actions'])
    assert.equal(wider.runtimeWidening[0].text, 'Connects to api.example-transit.net')
    const asked = await inject('PUT', `/extensions/installed/${extension.id}/release`, { ...pinOf(wider), expectedVersion: '1.0.1' }, ownerCookie)
    assert.equal(asked.json().code, 'RUNTIME_CONSENT_REQUIRED', asked.body)
    assert.equal((await owner('GET', `/extensions/installed/${extension.id}`)).extension.activeVersion, '1.0.1')
    await owner('PUT', `/extensions/installed/${extension.id}/release`, { ...pinOf(wider), expectedVersion: '1.0.1', allowRuntime: true })
    assert.equal((await owner('GET', `/extensions/installed/${extension.id}`)).extension.activeVersion, '1.1.0')

    // The connection keeps what the Owner approved (HAK-511), worded like the consent.
    const access = await owner('GET', `/integrations/${created.id}/access`)
    assert.deepEqual([access.publisher, access.approvedVersion], ['example-public/buses', '1.1.0'])
    assert.deepEqual(access.items.map(item => item.text), [
      'Connects to api.example.com', 'Connects to api.example-transit.net', 'Uses the household’s approximate location',
      'Sends your Account key to api.example.com', 'Responds when someone uses its widgets’ controls, such as play or a switch', 'Stores up to 1024 KB',
    ])
    // Rolling back to code the Owner approved needs nothing new, and going forward again doesn't ask twice.
    await owner('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.1.0' })
    assert.deepEqual((await owner('GET', `/extensions/installed/${extension.id}/release?version=1.1.0`)).runtimeWidening, [])
    assert.equal((await owner('GET', `/integrations/${created.id}/access`)).items.length, 6, 'a rollback keeps the approval')
    // A release can't send a secret the Owner entered somewhere new, even with their allowance.
    const redefining = await owner('GET', `/extensions/installed/${extension.id}/release?version=1.2.0`)
    assert.deepEqual(redefining.runtimeWidening.map(item => item.text), ['Sends your Account key to api.example-transit.net'])
    const refused = await inject('PUT', `/extensions/installed/${extension.id}/release`, { ...pinOf(redefining), expectedVersion: '1.0.1', allowRuntime: true }, ownerCookie)
    assert.equal(refused.json().code, 'EXTENSION_SECRET_REDEFINED', refused.body)
    assert.equal((await owner('GET', `/extensions/installed/${extension.id}`)).extension.activeVersion, '1.0.1')
  }

  // Retiring the connection deletes its store.
  await owner('DELETE', `/integrations/${created.id}`, undefined, 204)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.runtime_module_store')).rows[0].n, 0)
})
}

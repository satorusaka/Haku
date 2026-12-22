// The integration Settings tab through the whole server path (Extension Runtime doc 12, HAK-385 and HAK-386): a bus
// extension that starts with no stops, searches stops with the Owner's unsaved location, and lists the stops the Owner
// saves without a reconnect.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '../src/v1/modules/extensions/release.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-runtime-store-password'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
const arrivals = {
  name: 'example.buses.arrivals.v1',
  report: { type: 'object', required: ['stop', 'starts'], properties: { stop: { type: 'string', maxLength: 64 }, starts: { type: 'number' }, lat: { type: 'number' } } },
  actions: {},
}

const code = `
const all = [
  { value: '59009', label: 'Yishun Int', latitude: 1.4285, longitude: 103.8354 },
  { value: '83139', label: 'Opp Blk 1', latitude: 1.3150, longitude: 103.9020 },
];
const near = place => (a, b) => Math.hypot(a.latitude - place.latitude, a.longitude - place.longitude) - Math.hypot(b.latitude - place.latitude, b.longitude - place.longitude);
globalThis.__module = {
  catalog: async ctx => (ctx.settings.stops ?? []).map((stop, order) => ({ key: stop.value, label: stop.label, capabilities: ['example.buses.arrivals.v1'], order })),
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'example.buses.arrivals.v1', value: { stop: key, starts: 1 } })),
  options: async (ctx, key, { query }) => {
    const found = all.filter(stop => stop.label.toLowerCase().includes(query.toLowerCase()) || stop.value.startsWith(query));
    if (ctx.settings.place) found.sort(near(ctx.settings.place));
    return found.map(stop => ({ value: stop.value, label: stop.label }));
  },
}`

function githubFixture(repository) {
  const files = new Map()
  const bytes = jsonBytes(arrivals)
  const moduleBytes = Buffer.from(code)
  const sha = randomBytes(20).toString('hex')
  const manifest = {
    formatVersion: 1, id: 'example.buses', title: 'Buses', repository, version: '1.0.0', compatibility: { serverMajor: 1 },
    widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: sha256(bytes) }],
    connection: { household: true, settings: [
      { key: 'accountKey', label: 'Account key', secret: true, section: 'LTA DataMall' },
      { key: 'place', label: 'Location', type: 'location', default: 'none', required: false, section: 'Location' },
      { key: 'stops', label: 'Bus stops', type: 'choices', maxItems: 30, required: false, section: 'Bus stops' },
    ] },
    runtime: { module: { path: 'runtime/module.js', sha256: sha256(moduleBytes) }, refreshSeconds: 15,
      location: { precision: 'precise', purpose: 'Sorts stops by distance.' } },
  }
  files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(moduleBytes))
  files.set(`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(bytes))
  files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 303, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('the Settings tab adds stops to a running extension without a reconnect, and searches with unsaved settings', { skip: !database, timeout: 60000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_settings_' + suffix
  const role = 'haku_settings_' + suffix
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
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  const repository = 'example-public/buses'
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository)),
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
  const extension = (await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)).extension
  await owner('PUT', '/household/location', { label: 'Home', latitude: 1.4296, longitude: 103.8354, timeZone: 'Asia/Singapore' })

  // Adding asks only for the key; the connection starts with no stops.
  const created = await owner('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k1' } }, 201)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  assert.deepEqual((await owner('GET', `/integrations/${created.id}/resources`)).items, [])
  const connection = await owner('GET', `/integrations/${created.id}/connection`)
  assert.deepEqual(connection.settings, { accountKey: { set: true }, place: { value: '{"mode":"none"}' }, stops: { value: null } })
  const generation = async () => (await pool.query('SELECT connection_generation AS g FROM haku_v1.integrations WHERE id = $1', [created.id])).rows[0].g
  const live = await generation()

  // Search: by name or code with no location; nearest first with an unsaved custom place.
  const search = async (query, settings) => (await owner('POST', `/integrations/${created.id}/settings/stops/options`, { query, settings })).options.map(item => item.value)
  assert.deepEqual(await search('opp'), ['83139'])
  assert.deepEqual(await search(''), ['59009', '83139'])
  assert.deepEqual(await search('', { place: '{"mode":"custom","latitude":1.31,"longitude":103.9}' }), ['83139', '59009'])
  await owner('POST', `/integrations/${created.id}/settings/place/options`, { query: '' }, 404)
  await owner('POST', `/integrations/${created.id}/settings/stops/options`, { query: '', settings: { accountKey: 'stolen' } })

  // Saving stops lists them as resources on the same connection; the key stays as stored.
  const stops = JSON.stringify([{ value: '83139', label: 'Opp Blk 1' }, { value: '59009', label: 'Yishun Int', detail: 'Yishun Ave 2' }])
  await owner('PUT', `/integrations/${created.id}/settings`, { settings: { place: '{"mode":"household"}', stops } })
  const listed = await waitFor(async () => { const page = await owner('GET', `/integrations/${created.id}/resources`); return page.items.length === 2 && page })
  assert.deepEqual(listed.items.map(item => [item.label, item.order]).sort((a, b) => a[1] - b[1]), [['Opp Blk 1', 0], ['Yishun Int', 1]])
  assert.equal(await generation(), live, 'plain settings apply without a reconnect')
  await waitFor(async () => { const items = (await owner('GET', `/integrations/${created.id}/resources`)).items; return items.every(item => item.availability === 'ready') })
  assert.deepEqual((await owner('GET', `/integrations/${created.id}/connection`)).settings.accountKey, { set: true })

  // Bad values are refused field by field.
  const refused = await owner('PUT', `/integrations/${created.id}/settings`, { settings: { stops: '83139' } }, 422)
  assert.deepEqual(refused.issues.map(issue => issue.path), ['/settings/stops'])

  // Removing a stop retires its resource; a new secret reconnects.
  await owner('PUT', `/integrations/${created.id}/settings`, { settings: { stops: JSON.stringify([{ value: '59009', label: 'Yishun Int' }]) } })
  const current = async () => (await owner('GET', `/integrations/${created.id}/resources`)).items.filter(item => item.availability !== 'retired')
  await waitFor(async () => (await current()).length === 1)
  await owner('PUT', `/integrations/${created.id}/settings`, { settings: { accountKey: 'k2' } })
  await waitFor(async () => (await generation()) !== live)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  await waitFor(async () => JSON.stringify((await current()).map(item => [item.label, item.availability])) === '[["Yishun Int","ready"]]')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM haku_v1.audit_history WHERE action = 'integration.update'")).rows[0].n, 3)
})

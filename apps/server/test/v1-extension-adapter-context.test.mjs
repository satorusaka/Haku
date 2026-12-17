import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocketServer } from 'ws'
import { v1ExtensionManifestSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '../src/v1/modules/extensions/release.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { resolveAdapterSettings } from '../src/v1/modules/integrations/adapter-context.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-adapter-context-password'
const adapterAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })

const arrivals = {
  name: 'example.buses.arrivals.v1',
  report: { type: 'object', required: ['stop'], properties: { stop: { type: 'string', maxLength: 64 } } },
  actions: {},
}
const adapter = {
  household: true,
  settings: [
    { key: 'accountKey', label: 'Account key', secret: true },
    { key: 'radius', label: 'Stops to list', required: false },
  ],
}

test('manifests declare adapter settings with distinct keys', () => {
  const base = { formatVersion: 1, id: 'example.buses', title: 'Buses', repository: 'example/buses', version: '1.0.0',
    compatibility: { serverMajor: 1 }, widgets: [] }
  const parsed = v1ExtensionManifestSchema.parse({ ...base, adapter })
  assert.deepEqual(parsed.adapter.settings[0], { key: 'accountKey', label: 'Account key', type: 'text', secret: true, required: true, maxLength: 256 })
  assert.equal(v1ExtensionManifestSchema.safeParse({ ...base, adapter: { settings: [adapter.settings[0], adapter.settings[0]] } }).success, false)
  assert.equal(v1ExtensionManifestSchema.safeParse({ ...base, adapter: { settings: [{ key: 'Bad key', label: 'x' }] } }).success, false)
})

test('typed settings take their defaults, are checked and stored as text', () => {
  const declaration = { settings: [
    { key: 'units', label: 'Units', type: 'choice', options: [{ value: 'c', label: 'C' }, { value: 'f', label: 'F' }], default: 'c', required: true, maxLength: 256 },
    { key: 'every', label: 'Every', type: 'number', min: 1, max: 60, required: true, maxLength: 256 },
    { key: 'history', label: 'History', type: 'toggle', required: true, maxLength: 256 },
    { key: 'host', label: 'Address', type: 'address', required: false, maxLength: 256 },
  ] }
  assert.deepEqual(resolveAdapterSettings(declaration, { every: '05' }), { units: 'c', every: '5', history: 'false' })
  assert.deepEqual(resolveAdapterSettings(declaration, { every: '7', history: 'true', units: 'f', host: 'nas.lan:80' }, { every: '5' }),
    { units: 'f', every: '7', history: 'true', host: 'nas.lan:80' })
  const problem = (() => { try { resolveAdapterSettings(declaration, { every: '99', units: 'k', history: 'yes', host: 'a b' }) } catch (error) { return error } })()
  assert.equal(problem.code, 'INVALID_ADAPTER_SETTINGS')
  assert.deepEqual(problem.details.issues.map(issue => issue.path), ['/settings/units', '/settings/every', '/settings/history', '/settings/host'])
  assert.throws(() => resolveAdapterSettings(declaration, {}), { code: 'INVALID_ADAPTER_SETTINGS' }, 'a number without a default is required')
})

function githubFixture(repository) {
  const sha = randomBytes(20).toString('hex')
  const files = new Map()
  const bytes = jsonBytes(arrivals)
  const manifest = {
    formatVersion: 1, id: 'example.buses', title: 'Buses', repository, version: '1.0.0', compatibility: { serverMajor: 1 },
    widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: sha256(bytes) }], adapter,
  }
  files.set(`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(bytes))
  files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 302, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=10`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

/** An adapter that records each hello and lists two stops, the nearer one first by order. */
async function fakeAdapter(t) {
  const hellos = []
  const peer = new WebSocketServer({ host: adapterAddress, port: 0 })
  t.after(async () => {
    for (const socket of peer.clients) socket.terminate()
    await new Promise(resolve => peer.close(resolve))
  })
  await once(peer, 'listening')
  peer.on('connection', (socket, incoming) => {
    const token = incoming.headers.authorization?.slice(7)
    let seq = 0
    let generation
    const send = body => socket.send(JSON.stringify({ ...body, v: 1, generation, seq: ++seq }))
    socket.on('message', data => {
      const frame = JSON.parse(data.toString())
      if (frame.type === 'hello') {
        hellos.push(frame)
        generation = frame.generation
        const snapshotId = randomUUID()
        send({ type: 'ready', major: 1, adapterName: 'Buses', adapterVersion: '1.0', providerInstanceId: token, capabilities: [arrivals.name] })
        send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: [
          { key: '59073', label: 'A stop far away', capabilities: [arrivals.name], order: 1 },
          { key: '59009', label: 'Z stop next door', capabilities: [arrivals.name], order: 0 },
          { key: 'extra', label: 'Unordered', capabilities: [arrivals.name] },
        ] })
        send({ type: 'baseline.end', snapshotId })
      } else if (frame.type === 'ping') {
        send({ type: 'pong', nonce: frame.nonce })
      }
    })
  })
  return { hellos, port: peer.address().port }
}

test('linked adapters get the household location and the Owner’s adapter settings', { skip: !database || !adapterAddress, timeout: 30000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_adapter_context_' + suffix
  const role = 'haku_adapter_context_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    try {
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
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

  const fake = await fakeAdapter(t)
  const hostname = 'buses-adapter.test'
  const socketOptions = { privateDockerHosts: new Set([hostname]), lookupAll: async host => {
    if (host !== hostname) throw new Error('Unknown fixture hostname')
    return [{ address: adapterAddress, family: 4 }]
  } }
  const repository = 'example-public/buses'
  const key = randomBytes(32)
  lifecycle = createIntegrationLifecycle(pool, key, socketOptions)
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository)),
  })
  await lifecycle.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code, username: 'Owner', password })
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload, ownerCookie)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  async function waitFor(poll) {
    for (let tick = 0; tick < 200; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }

  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const preview = await owner('GET', '/extensions/catalog/release?repository=' + repository + '&version=1.0.0')
  const { version, manifestDigest, githubId, commit } = preview
  const extension = (await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit }, 201)).extension

  const endpoint = 'ws://' + hostname + ':' + fake.port
  const config = { name: 'Buses', kind: 'external', endpoint, credential: randomUUID(), extensionId: extension.id }

  // A required setting must be filled in, and only declared settings are taken.
  const missing = await owner('POST', '/integrations/test', config, 422)
  assert.equal(missing.code, 'INVALID_ADAPTER_SETTINGS')
  assert.deepEqual(missing.issues.map(issue => issue.path), ['/settings/accountKey'])
  const unknown = await owner('POST', '/integrations/test', { ...config, settings: { accountKey: 'test-account-key-k1', other: 'x' } }, 422)
  assert.deepEqual(unknown.issues.map(issue => issue.path), ['/settings/other'])
  // An unlinked adapter gets neither the household nor settings.
  const { extensionId: _unused, ...unlinked } = config
  // It can't serve the extension's capability, so it tests incompatible, but it was still greeted.
  assert.equal((await owner('POST', '/integrations/test', unlinked)).result, 'incompatible')
  assert.equal('household' in fake.hellos.at(-1), false)
  assert.equal('settings' in fake.hellos.at(-1), false)

  assert.equal((await owner('POST', '/integrations/test', { ...config, settings: { accountKey: ' test-account-key-k1 ' } })).result, 'ready')
  assert.deepEqual(fake.hellos.at(-1).settings, { accountKey: 'test-account-key-k1' })
  assert.equal(fake.hellos.at(-1).household, null)

  const created = await owner('POST', '/integrations', { ...config, settings: { accountKey: 'test-account-key-k1', radius: '20' } }, 201)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  assert.deepEqual(fake.hellos.at(-1).settings, { accountKey: 'test-account-key-k1', radius: '20' })

  // The secret never comes back; plain settings do.
  const connection = await owner('GET', `/integrations/${created.id}/connection`)
  assert.deepEqual(connection.settings, { accountKey: { set: true }, radius: { value: '20' } })
  const { rows: [stored] } = await pool.query('SELECT settings_envelope FROM haku_v1.integrations WHERE id = $1', [created.id])
  assert.match(stored.settings_envelope, /^v1\./)
  // A long value: a short one could turn up in random ciphertext by chance.
  assert.equal(stored.settings_envelope.includes('test-account-key-k1'), false)

  // Pickers follow the adapter's order, then label.
  const resources = await owner('GET', `/integrations/${created.id}/resources`)
  assert.deepEqual(Object.fromEntries(resources.items.map(item => [item.label, item.order])),
    { 'A stop far away': 1, 'Z stop next door': 0, Unordered: undefined })

  // Setting the household location reconnects the adapter with it.
  const before = fake.hellos.length
  await owner('PUT', '/household/location', { label: 'Home', latitude: 1.43, longitude: 103.84, timeZone: 'Asia/Singapore' })
  await waitFor(() => fake.hellos.length > before && fake.hellos.at(-1).household)
  assert.deepEqual(fake.hellos.at(-1).household, { latitude: 1.43, longitude: 103.84, timeZone: 'Asia/Singapore' })
  assert.deepEqual(fake.hellos.at(-1).settings, { accountKey: 'test-account-key-k1', radius: '20' })
  // Formats don't change what adapters get, so they stay connected.
  const settled = fake.hellos.length
  await owner('PUT', '/household/formats', { locale: null, hourCycle: 'auto', units: 'auto' })
  await sleep(200)
  assert.equal(fake.hellos.length, settled)

  // A new key at the same endpoint reconnects with the stored token; left-out settings keep their values.
  await owner('PUT', `/integrations/${created.id}`, { name: 'Buses', kind: 'external', endpoint, settings: { accountKey: 'k2' } })
  await waitFor(() => fake.hellos.at(-1).settings?.accountKey === 'k2')
  assert.deepEqual(fake.hellos.at(-1).settings, { accountKey: 'k2', radius: '20' })
  // Rotating the token keeps the settings.
  await owner('PUT', `/integrations/${created.id}/credential`, { credential: config.credential })
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  assert.deepEqual(fake.hellos.at(-1).settings, { accountKey: 'k2', radius: '20' })
})

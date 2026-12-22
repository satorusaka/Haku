// What Haku tells a module that follows only what is in use (HAK-564), through the server: Studio watching a Space, a
// published widget, and an event a display shows.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocketServer } from 'ws'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { seedV3Builtins } from '../src/v1/modules/widgets/v3-builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { sha256 } from '@haku/extension-host/release'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const number = 'sensor.number.v1'

const reading = {
  formatVersion: 3, kind: 'widget', key: 'demo.reading', release: '1.0.0', title: 'Reading', settings: {}, inputs: { now: { capability: number } },
  layouts: [{ footprint: '2x2', root: { type: 'value', value: { ref: 'now.value' }, unit: { ref: 'now.unit' }, fallback: '—' } }],
}

/** An extension with one address setting, which gives the module its device. */
function github(repository) {
  const sha = randomBytes(20).toString('hex')
  const file = value => { const bytes = Buffer.from(JSON.stringify(value)); return { type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') } }
  const capability = { name: 'example.home.extra.v1', report: { type: 'object', properties: {} }, actions: {} }
  const files = new Map([
    [`/repos/${repository}`, { id: 304, full_name: repository, private: false, default_branch: 'main' }],
    [`/repos/${repository}/releases?per_page=30`, []],
    [`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } }],
    [`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, file(capability)],
    [`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, file({
      formatVersion: 1, id: 'example.home', title: 'Home', repository, version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
      capabilities: [{ path: 'capabilities/0.json', sha256: sha256(Buffer.from(JSON.stringify(capability))) }],
      connection: { settings: [{ key: 'home', label: 'Address' }] },
    })],
  ])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('Haku tells a module what displays and Studio use', { skip: !database, timeout: 60_000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_use_${suffix}`, role = `haku_use_serve_${suffix}`, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    try { await lifecycle?.close(); await app?.close(); await pool?.end(); await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedV3Builtins(pool)
  const code = `globalThis.__module = {
    catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); return ['lamp', 'fan', 'door'].map(key => ({ key, label: key, capabilities: ['${number}'] })) },
    follow: async (ctx, keys) => ctx.log('info', 'follow ' + [...keys].sort().join()),
    refresh: async (ctx, keys) => keys.map(key => ({ key, capability: '${number}', value: { value: 5, unit: 'W' } })),
  }`
  const device = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => { for (const socket of device.clients) socket.terminate(); device.close() })
  const repository = 'example-public/home'
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {
    runtimeModules: new Map([['home', { name: 'home', code, trustedCertificates: {}, runtime: runtimeDeclarationSchema.parse({
      live: 'used', local: [{ setting: 'home', protocols: ['http', 'ws'], purpose: 'Home' }], settings: [{ key: 'home' }],
    }) }]]),
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: device.address().port }) },
    studioLingerMs: 700,
  })
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(github(repository)) })
  await lifecycle.start()
  const bootstrap = await app.inject({ method: 'POST', url: '/api/v1/auth/bootstrap', headers: { origin }, payload: { code: setupCode, username: 'Owner', password: 'test-only-use-password' } })
  const cookie = bootstrap.headers['set-cookie'].split(';')[0]
  async function call(method, path, payload, status = 200) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload: payload === undefined ? undefined : JSON.stringify(payload),
      headers: { origin, cookie, 'x-haku-widget-format': '3', ...(payload === undefined ? {} : { 'content-type': 'application/json' }) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  async function until(poll, what) {
    for (let tick = 0; tick < 400; tick++) {
      if (await poll()) return
      await sleep(25)
    }
    assert.fail(what)
  }
  await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const { version, manifestDigest, githubId, commit } = await call('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.0`)
  const { extension } = await call('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit }, 201)
  const { id } = await call('POST', '/integrations', { name: 'Home', kind: 'extension', endpoint: 'haku-runtime://home', extensionId: extension.id, settings: { home: 'http://home.lan:8123' } }, 201)
  await until(async () => (await call('GET', `/integrations/${id}`)).status === 'ready', 'it connects')
  const list = async () => (await call('GET', `/integrations/${id}/resources`)).items
  const resources = Object.fromEntries((await list()).map(item => [item.key, item.id]))
  for (const key of ['lamp', 'fan']) await call('PUT', `/integrations/${id}/resources/${resources[key]}/enabled`, { enabled: true })
  await call('PUT', `/integrations/${id}/resources/${resources.door}/enabled`, { enabled: false })
  const told = async () => (await call('GET', `/integrations/${id}/runtime`)).logs.map(({ message }) => message).filter(message => message.startsWith('follow')).at(-1)
  assert.equal(await told(), 'follow ')
  assert.deepEqual((await list()).map(item => [item.key, item.availability]).sort(), [['door', 'unavailable'], ['fan', 'ready'], ['lamp', 'ready']],
    'a resource nothing uses is not in trouble')

  // Studio reads a Space's values: everything the Owner turned on is in use, until a while after it stops looking.
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const shown = async () => Object.fromEntries((await call('GET', `/spaces/${spaceId}/resources?values=true`)).items.map(item => [item.label, item.values[number]?.value]))
  assert.deepEqual(await shown(), { fan: undefined, lamp: undefined })
  const opened = performance.now()
  await until(async () => (await shown()).lamp === 5, 'values arrive')
  assert.ok(performance.now() - opened < 1000)
  assert.equal(await told(), 'follow fan,lamp')
  await until(async () => await told() === 'follow ', 'Studio is closed')

  // A published widget keeps its resource in use.
  const definition = await call('POST', '/widgets/imports', reading, 201)
  await call('PUT', `/widgets/${definition.definitionId}/active`, { versionId: definition.id, expectedActiveVersionId: null })
  const display = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Hall' }, 201)
  const draft = await call('GET', `/displays/${display.id}/draft`)
  const instanceId = randomUUID()
  draft.configuration.pages[0].widgets = [{ id: instanceId, definitionId: definition.definitionId, settings: {}, bindings: { now: resources.lamp } }]
  draft.configuration.pages[0].layouts.landscape.placements = [{ instanceId, col: 0, row: 0, cols: 2, rows: 2 }]
  await call('PUT', `/displays/${display.id}/draft`, { expectedVersion: draft.version, configuration: draft.configuration })
  const published = performance.now()
  await call('POST', `/displays/${display.id}/publications`, { expectedVersion: draft.version + 1, expectedRevisionId: null }, 201)
  await until(async () => await told() === 'follow lamp', 'the widget is told')
  assert.ok(performance.now() - published < 1000)

  // So does an event a display may show, while it lasts.
  let events = [resources.fan]
  lifecycle.use.events(() => events)
  lifecycle.use.changed()
  await until(async () => await told() === 'follow fan,lamp', 'the event is told')
  events = []
  lifecycle.use.changed()
  await until(async () => await told() === 'follow lamp', 'and is over')

  // Turning a resource off ends its use.
  await call('PUT', `/integrations/${id}/resources/${resources.lamp}/enabled`, { enabled: false })
  await until(async () => await told() === 'follow ', 'a resource that is off is not used')
  await call('PUT', `/integrations/${id}/resources/${resources.lamp}/enabled`, { enabled: true })
  await until(async () => await told() === 'follow lamp', 'and on again is')
})

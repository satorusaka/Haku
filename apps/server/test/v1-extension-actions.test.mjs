import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocketServer } from 'ws'
import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { seedV3Builtins } from '../src/v1/modules/widgets/v3-builtins.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '../src/v1/modules/extensions/release.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { createRuntimeCommands } from '../src/v1/modules/runtime/commands.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-extension-actions-password'
const adapterAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })

const graph = {
  name: 'example.contrib.graph.v1',
  report: {
    type: 'object', required: ['total'], properties: {
      total: { type: 'integer', minimum: 0 }, login: { type: 'string', maxLength: 39, nullable: true },
    },
  },
  actions: {
    refresh: { args: { type: 'object', properties: {} } },
    setRange: { args: { type: 'object', required: ['weeks'], properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 } } } },
  },
}
const widget = {
  formatVersion: 3, kind: 'widget', key: 'example.contrib.graph', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: { capability: graph.name } }, settings: {},
  layouts: [{
    footprint: '4x2', root: { type: 'column', children: [
      { type: 'text', text: { ref: 'contrib.login' } },
      { type: 'button', action: { input: 'contrib', name: 'refresh' }, args: {}, label: 'Refresh' },
      { type: 'button', action: { input: 'contrib', name: 'setRange' }, args: { weeks: 4 }, label: 'Month' },
    ] },
  }],
}

function githubFixture(repository) {
  const sha = randomBytes(20).toString('hex')
  const files = new Map()
  const manifest = {
    formatVersion: 1, id: 'example.contrib', title: 'Contributions', repository, version: '1.0.0',
    compatibility: { serverMajor: 1 }, widgets: [], capabilities: [],
  }
  for (const [kind, item] of [['widgets', widget], ['capabilities', graph]]) {
    const bytes = jsonBytes(item)
    manifest[kind].push({ path: kind + '/0.json', sha256: sha256(bytes) })
    files.set(`/repos/${repository}/contents/${kind}/0.json?ref=${sha}`, fromFile(bytes))
  }
  files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 301, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

/** An adapter that serves the extension's capability, plus one it doesn't define and one standard sensor. */
async function fakeAdapter(t) {
  const invocations = []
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
        generation = frame.generation
        const snapshotId = randomUUID()
        const at = new Date().toISOString()
        send({ type: 'ready', major: 1, adapterName: 'Contributions', adapterVersion: '1.0', providerInstanceId: token,
          capabilities: [graph.name, 'example.other.feed.v1', 'sensor.number.v1'] })
        send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: [
          { key: 'octocat', label: 'octocat', capabilities: [graph.name, 'sensor.number.v1'] },
          { key: 'feed', label: 'Feed', capabilities: ['example.other.feed.v1'] },
        ] })
        send({ type: 'observations', observations: [
          { key: 'octocat', capability: graph.name, reportedAt: at, availability: 'ready', value: { total: -5 } },
          { key: 'octocat', capability: graph.name, reportedAt: at, availability: 'ready', value: { total: 12, login: 'octocat' } },
          { key: 'octocat', capability: 'sensor.number.v1', reportedAt: at, availability: 'ready', value: { value: 12 } },
        ] })
        send({ type: 'baseline.end', snapshotId })
      } else if (frame.type === 'invoke') {
        invocations.push(frame)
        send({ type: 'result', invocationId: frame.invocationId, outcome: frame.action === 'refresh' ? 'accepted' : 'declined' })
      } else if (frame.type === 'ping') {
        send({ type: 'pong', nonce: frame.nonce })
      }
    })
  })
  return { invocations, port: peer.address().port }
}

test('external adapters serve extension capabilities and actions for linked connections', { skip: !database || !adapterAddress, timeout: 30000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_extension_actions_' + suffix
  const role = 'haku_extension_actions_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, commands, setup
  t.after(async () => {
    await setup?.end()
    await commands?.close()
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
  setup = new pg.Client({ connectionString: url.href })
  await setup.connect()
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedV3Builtins(pool)

  const adapter = await fakeAdapter(t)
  const hostname = 'contributions-adapter.test'
  const socketOptions = { privateDockerHosts: new Set([hostname]), lookupAll: async host => {
    if (host !== hostname) throw new Error('Unknown fixture hostname')
    return [{ address: adapterAddress, family: 4 }]
  } }
  const repository = 'example-public/contributions'
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), socketOptions)
  commands = createRuntimeCommands(pool, lifecycle, () => assert.fail('Command worker failed.'))
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, commands,
    setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository)),
  })
  await lifecycle.start()
  await commands.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '3', ...(cookie ? { cookie } : {}) } })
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

  // A link adds the extension's capabilities; a capability the extension doesn't define stays unsupported.
  const endpoint = 'ws://' + hostname + ':' + adapter.port
  const config = { name: 'Contributions', kind: 'external', endpoint, credential: randomUUID() }
  assert.deepEqual(await owner('POST', '/integrations/test', config), { result: 'ready', capabilities: ['sensor.number.v1'] })
  assert.deepEqual(await owner('POST', '/integrations/test', { ...config, extensionId: extension.id }),
    { result: 'ready', capabilities: [graph.name, 'sensor.number.v1'] })
  assert.equal((await owner('POST', '/integrations/test', { ...config, kind: 'home-assistant', endpoint: 'https://' + hostname,
    extensionId: extension.id }, 422)).code, 'EXTENSION_LINK_UNSUPPORTED')
  assert.equal((await owner('POST', '/integrations/test', { ...config, extensionId: randomUUID() }, 404)).code, 'NOT_FOUND')

  const linked = await owner('POST', '/integrations', { ...config, extensionId: extension.id }, 201)
  assert.equal(linked.extensionId, extension.id)
  const unlinked = await owner('POST', '/integrations', { ...config, name: 'Unlinked', credential: randomUUID() }, 201)
  assert.equal(unlinked.extensionId, null)
  const resources = id => owner('GET', `/integrations/${id}/resources`).then(page => page.items)
  const [resource] = await waitFor(async () => {
    const items = await resources(linked.id)
    return items[0]?.availability === 'ready' && items
  })
  assert.deepEqual([resource.label, resource.capabilities], ['octocat', [graph.name, 'sensor.number.v1']])
  const integration = await owner('GET', '/integrations/' + linked.id)
  assert.equal(integration.rejectedReports, 1, 'the report outside the schema is dropped and counted')
  const [plain] = await waitFor(async () => {
    const items = await resources(unlinked.id)
    return items.length && items
  })
  assert.deepEqual(plain.capabilities, ['sensor.number.v1'], 'an unlinked connection serves standard capabilities only')
  assert.equal((await owner('DELETE', '/extensions/installed/' + extension.id, undefined, 409)).code, 'EXTENSION_IN_USE')

  // Publish the extension's widget. Only a resource from the linked connection can feed it.
  const space = await owner('POST', '/spaces', { name: 'Desk' }, 201)
  const display = await owner('POST', `/spaces/${space.id}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Desk screen' }, 201)
  const displayPath = '/displays/' + display.id
  const definition = (await owner('GET', '/widgets')).items.find(item => item.key === widget.key)
  const instanceId = randomUUID()
  const draft = (await owner('GET', displayPath + '/draft')).configuration
  const placeWidget = resourceId => {
    const configuration = structuredClone(draft)
    configuration.pages[0].widgets.push({ id: instanceId, definitionId: definition.id, bindings: { contrib: resourceId }, settings: {} })
    configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
    return configuration
  }
  await setup.query('UPDATE haku_v1.resources SET capabilities = $2 WHERE id = $1', [plain.id, [graph.name, 'sensor.number.v1']])
  await owner('PUT', displayPath + '/draft', { expectedVersion: 0, configuration: placeWidget(plain.id) })
  const refused = await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 422)
  assert.deepEqual(refused.issues.map(issue => [issue.code, issue.message]), [
    ['INCOMPATIBLE_RESOURCE', 'Choose a resource from a connection linked to the extension that defines this capability.'],
  ])
  await owner('PUT', displayPath + '/draft', { expectedVersion: 1, configuration: placeWidget(resource.id) })
  const revisionId = (await owner('POST', displayPath + '/publications', { expectedVersion: 2, expectedRevisionId: null }, 201)).id

  const link = await owner('POST', displayPath + '/pairing-links', undefined, 201)
  const pairCode = new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair')
  const paired = await inject('POST', '/pairings/redeem', { displayId: display.id, code: pairCode })
  assert.equal(paired.statusCode, 201, paired.body)
  const device = paired.headers['set-cookie'].split(';')[0]
  const snapshot = v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + revisionId, undefined, device)).json())
  assert.deepEqual(snapshot.capabilities, [graph], 'displays receive the contracts their widgets use')
  assert.deepEqual(snapshot.widgets[0].inputs.contrib.value, { total: 12, login: 'octocat' })
  assert.deepEqual(snapshot.widgets[0].availableActions, [{ inputKey: 'contrib', action: 'refresh' }, { inputKey: 'contrib', action: 'setRange' }])

  // Extension actions run through the adapter: accepted confirms, declined fails, bad arguments never dispatch.
  async function command(action, args) {
    const commandId = randomUUID()
    const sent = await inject('POST', '/runtime/commands', { commandId, revisionId, instanceId, inputKey: 'contrib', action, args }, device)
    if (sent.statusCode !== 202) return sent.json()
    return waitFor(async () => {
      const { status } = (await inject('GET', '/runtime/commands/' + commandId, undefined, device)).json()
      return !['accepted', 'dispatching'].includes(status) && status
    })
  }
  assert.equal((await command('setRange', { weeks: 99 })).code, 'INVALID_ARGUMENTS')
  assert.equal(await command('refresh', {}), 'confirmed')
  assert.equal(await command('setRange', { weeks: 4 }), 'failed')
  assert.deepEqual(adapter.invocations.map(item => [item.key, item.capability, item.action, item.args]), [
    ['octocat', graph.name, 'refresh', {}], ['octocat', graph.name, 'setRange', { weeks: 4 }],
  ])
})

import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { v1RuntimeSnapshotSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { createRuntimeCommands } from '../src/v1/modules/runtime/commands.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-extension-actions-password'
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
  formatVersion: 1, kind: 'widget', key: 'example.contrib.graph', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: { capability: graph.name } }, settings: {},
  layouts: [{
    footprint: '4x2', root: { type: 'column', children: [
      { type: 'text', text: { ref: 'contrib.login' } },
      { type: 'button', action: { input: 'contrib', name: 'refresh' }, args: {}, label: 'Refresh' },
      { type: 'button', action: { input: 'contrib', name: 'setRange' }, args: { weeks: 4 }, label: 'Month' },
    ] },
  }],
}

/**
 * A module that serves the extension's capability, plus one it doesn't define and one standard sensor. Its first report
 * is outside the schema. It logs each invocation, so the test can read them back.
 */
const code = `let reported = false
globalThis.__module = {
  catalog: async () => [
    { key: 'octocat', label: 'octocat', capabilities: ['${graph.name}', 'sensor.number.v1'] },
    { key: 'feed', label: 'Feed', capabilities: ['example.other.feed.v1'] },
  ],
  refresh: async () => {
    const first = reported ? [] : [{ key: 'octocat', capability: '${graph.name}', value: { total: -5 } }]
    reported = true
    return [...first,
      { key: 'octocat', capability: '${graph.name}', value: { total: 12, login: 'octocat' } },
      { key: 'octocat', capability: 'sensor.number.v1', value: { value: 12 } }]
  },
  invoke: async (ctx, request) => {
    ctx.log('info', JSON.stringify(request))
    return request.action === 'refresh' ? 'accepted' : 'declined'
  },
}`

function githubFixture(repository) {
  const sha = randomBytes(20).toString('hex')
  const files = new Map()
  const manifest = {
    formatVersion: 1, id: 'example.contrib', title: 'Contributions', repository, version: '1.0.0',
    compatibility: { serverMajor: 1 }, widgets: [], capabilities: [],
    runtime: { module: { path: 'runtime/module.js', sha256: sha256(Buffer.from(code)) }, refreshSeconds: 15, actions: true },
  }
  files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(Buffer.from(code)))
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

test('extension modules serve their own capabilities and actions for linked connections', { skip: !database, timeout: 30000 }, async t => {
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
  await seedBuiltins(pool)

  // The same code as a development module, whose connection isn't linked to the extension.
  const runtimeModules = new Map([['plain', { name: 'plain', code, trustedCertificates: {}, runtime: runtimeDeclarationSchema.parse({ refreshSeconds: 15 }) }]])
  const repository = 'example-public/contributions'
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), { runtimeModules })
  commands = createRuntimeCommands(pool, lifecycle, () => assert.fail('Command worker failed.'))
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, commands,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository)),
  })
  await lifecycle.start()
  await commands.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password })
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
  const extension = (await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)).extension

  // A link adds the extension's capabilities; a capability the extension doesn't define stays unsupported.
  const plainConfig = { name: 'Contributions', kind: 'extension', endpoint: 'haku-runtime://plain' }
  const config = { ...plainConfig, endpoint: 'haku-runtime://example.contrib', extensionId: extension.id }
  const tested = async body => {
    const { result, capabilities } = await owner('POST', '/integrations/test', body)
    return [result, ...[graph.name, 'example.other.feed.v1', 'sensor.number.v1'].filter(name => capabilities.includes(name))]
  }
  assert.deepEqual(await tested(plainConfig), ['ready', 'sensor.number.v1'])
  assert.deepEqual(await tested(config), ['ready', graph.name, 'sensor.number.v1'])
  assert.equal((await owner('POST', '/integrations/test', { ...config, extensionId: randomUUID() }, 404)).code, 'NOT_FOUND')

  const linked = await owner('POST', '/integrations', config, 201)
  assert.equal(linked.extensionId, extension.id)
  const unlinked = await owner('POST', '/integrations', { ...plainConfig, name: 'Unlinked' }, 201)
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
  assert.deepEqual((await owner('GET', '/extensions/installed/' + extension.id + '/removal')).connections.map(item => item.id), [linked.id], 'only linked connections go with it')

  // Publish the extension's widget. Only a resource from the linked connection can feed it.
  const space = await owner('POST', '/spaces', { name: 'Desk' }, 201)
  const display = await owner('POST', `/spaces/${space.id}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Desk screen' }, 201)
  const displayPath = '/displays/' + display.id
  const definition = (await owner('GET', '/widgets?limit=1000')).items.find(item => item.key === widget.key)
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
  // A widget on the work board doesn't block publishing, whatever is wrong with it: it stays in the draft (HAK-730).
  const withBoard = placeWidget(resource.id)
  const boardId = randomUUID()
  withBoard.pages[0].widgets.unshift({ id: boardId, definitionId: definition.id, bindings: { contrib: plain.id }, settings: {} })
  await owner('PUT', displayPath + '/draft', { expectedVersion: 1, configuration: withBoard })
  const revisionId = (await owner('POST', displayPath + '/publications', { expectedVersion: 2, expectedRevisionId: null }, 201)).id
  const widgetsOf = configuration => configuration.pages[0].widgets.map(item => item.id)
  assert.deepEqual(widgetsOf((await owner('GET', displayPath + '/publications/' + revisionId)).configuration), [instanceId])
  assert.deepEqual(widgetsOf((await owner('GET', displayPath + '/draft')).configuration), [boardId, instanceId])

  const paired = await pairDisplay(app, { origin, ownerCookie, displayId: display.id })
  const device = paired.headers['set-cookie'].split(';')[0]
  const snapshot = v1RuntimeSnapshotSchema.parse((await inject('GET', '/runtime/snapshot?revisionId=' + revisionId, undefined, device)).json())
  assert.deepEqual(snapshot.capabilities, [graph], 'displays receive the contracts their widgets use')
  assert.deepEqual(snapshot.widgets[0].inputs.contrib.value, { total: 12, login: 'octocat' })
  assert.deepEqual(snapshot.widgets[0].availableActions, [{ inputKey: 'contrib', action: 'refresh' }, { inputKey: 'contrib', action: 'setRange' }])

  // Extension actions run through the module: accepted confirms, declined fails, bad arguments never dispatch.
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
  const { logs } = await owner('GET', `/integrations/${linked.id}/runtime`)
  const wrong = logs.filter(line => line.message.startsWith('Report refused'))
  assert.match(wrong.map(line => line.message).join(), /^Report refused: \S+ for octocat at total: [^,]+$/, 'The report it got wrong is there with its reason.')
  assert.deepEqual(logs.filter(line => !wrong.includes(line)).map(line => JSON.parse(line.message)).map(item => [item.key, item.capability, item.action, item.args]), [
    ['octocat', graph.name, 'refresh', {}], ['octocat', graph.name, 'setRange', { weeks: 4 }],
  ])

  // Calibrating refits the published pages and puts them live; edits nobody published stay in the draft (HAK-731).
  const revision = async () => {
    const { activeRevisionId } = await owner('GET', displayPath)
    return { id: activeRevisionId, configuration: (await owner('GET', displayPath + '/publications/' + activeRevisionId)).configuration }
  }
  const calibrate = async screen => (await inject('POST', '/runtime/calibration', screen, device)).json()
  const listed = async () => (await owner('GET', `/spaces/${space.id}/displays`)).items.find(item => item.id === display.id)
  const edited = (await owner('GET', displayPath + '/draft'))
  edited.configuration.pages[0].name = 'Not published'
  await owner('PUT', displayPath + '/draft', { expectedVersion: edited.version, configuration: edited.configuration })
  const larger = await calibrate({ widthCssPx: 1024, heightCssPx: 600 })
  assert.deepEqual([larger.live, larger.change, larger.unplaced], [true, 'resized', 0])
  const refitted = await revision()
  assert.notEqual(refitted.id, revisionId)
  assert.deepEqual(refitted.configuration.profiles.landscape, larger.profile)
  assert.deepEqual(widgetsOf(refitted.configuration), [instanceId])
  assert.notEqual(refitted.configuration.pages[0].name, 'Not published')
  const refittedDraft = await owner('GET', displayPath + '/draft')
  assert.deepEqual([refittedDraft.version, refittedDraft.activeRevisionId, refittedDraft.configuration.pages[0].name], [larger.version, refitted.id, 'Not published'])
  assert.deepEqual(widgetsOf(refittedDraft.configuration), [boardId, instanceId])
  assert.equal((await listed()).widgetsToPlace, 0, 'a widget someone left on the work board needs nothing')
  // The same screen again publishes nothing.
  assert.equal((await calibrate({ widthCssPx: 1024, heightCssPx: 600 })).live, true)
  assert.equal((await revision()).id, refitted.id)

  // A widget the new grid has no room for leaves the display and waits on the work board at its size.
  const smaller = await calibrate({ widthCssPx: 200, heightCssPx: 160 })
  assert.deepEqual([smaller.live, smaller.unplaced], [true, 1])
  assert.deepEqual(widgetsOf((await revision()).configuration), [])
  const left = await owner('GET', displayPath + '/draft')
  assert.deepEqual(left.parking, [{ instanceId, orientation: 'landscape', cols: 4, rows: 2 }])
  assert.equal((await listed()).widgetsToPlace, 1)
  // Moving it on the board, like placing or removing it, settles it.
  await owner('PUT', displayPath + '/draft', { expectedVersion: left.version, configuration: left.configuration, parking: [{ ...left.parking[0], x: 0, y: 400 }] })
  assert.equal((await listed()).widgetsToPlace, 0)
})

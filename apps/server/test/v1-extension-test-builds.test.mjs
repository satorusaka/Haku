// Test builds (HAK-600): an unpublished extension installed from a .haku file while Developer mode is on. It may
// change under the same version as often as its author likes, and leaves nothing behind when the published version
// returns.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import {
  v1ExtensionActivationSchema, v1ExtensionDetailSchema, v1ExtensionInstalledListSchema, v1ExtensionTestBuildCheckSchema,
} from '@haku/contracts'
import { extensionFileMaxBytes, packExtensionFile } from '@haku/extension-host/extension-file'
import { sha256 } from '@haku/extension-host/release'
import sharp from 'sharp'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const options = { skip: !database, timeout: 90_000 }
const repository = 'example-public/buses'
const capability = 'example.buses.arrivals.v1'
const arrivals = (maximum = 9) => ({
  name: capability, actions: {},
  report: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0, maximum } } },
})
const widget = ({ release = '1.0.0', label = 'Buses', footprint = '4x2' } = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'example.buses.next', release, title: label,
  inputs: { buses: { capability, optional: true } }, settings: {},
  layouts: [{ footprint, root: { type: 'column', children: [{ type: 'text', text: label }, { type: 'value', value: { ref: 'buses.count' } }] } }],
})
/** Keeps `mark` in its store, so a test sees whose data is there. */
const moduleWriting = mark => `globalThis.__module = {
  catalog: async ctx => { await ctx.store.set('mark', '${mark}'); return [{ key: 'stop', label: 'Stop', capabilities: ['${capability}'], order: 0 }] },
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { count: 3 } })),
}`

/** A release's files, as \`haku build\` would make them. */
function release({ id = 'example.buses', from = repository, version = '1.0.0', widgets = [widget({ release: version })], capabilities = [arrivals()], module, runtime = {}, icon, haku } = {}) {
  const files = new Map()
  const add = (path, bytes) => { files.set(path, Buffer.from(bytes)); return { path, sha256: sha256(Buffer.from(bytes)) } }
  const manifest = {
    formatVersion: 1, id, title: 'Buses', repository: from, version, compatibility: { serverMajor: 1, haku },
    ...(icon ? { iconFile: add('release/icon.png', icon) } : {}),
    widgets: widgets.map((item, index) => add(`release/${index}.widget.json`, JSON.stringify(item))),
    capabilities: capabilities.map((item, index) => add(`release/${index}.capability.json`, JSON.stringify(item))),
    ...(module ? { connection: { settings: [{ key: 'accountKey', label: 'Account key', secret: true }] }, runtime: { module: add('release/runtime.js', module), refreshSeconds: 15, ...runtime } } : {}),
  }
  files.set('haku-extension.json', Buffer.from(JSON.stringify(manifest)))
  return files
}

function githubFixture() {
  const table = new Map()
  const published = []
  return {
    publish(version, about = {}) {
      const sha = randomBytes(20).toString('hex')
      table.set(`/repos/${repository}`, { id: 404, full_name: repository, private: false, default_branch: 'main' })
      for (const ref of [sha, 'v' + version]) for (const [path, bytes] of release({ version, ...about })) {
        table.set(`/repos/${repository}/contents/${path}?ref=${ref}`, { type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
      }
      table.set(`/repos/${repository}/git/ref/tags/v${version}`, { ref: 'refs/tags/v' + version, object: { type: 'commit', sha } })
      published.unshift({ tag_name: 'v' + version, draft: false, prerelease: false, published_at: null })
    },
    async read(path) {
      if (path === `/repos/${repository}/releases?per_page=30` && published.length) return published
      if (!table.has(path)) throw new HttpReadError('httpStatus', 404)
      return table.get(path)
    },
  }
}

async function server(t) {
  const name = 'haku_test_builds_' + randomBytes(8).toString('hex'), role = name, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, updates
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
  const github = githubFixture()
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    serverVersion: '0.2.0', extensions: { ...githubExtensions(github.read), updates: { onReady: handle => { updates = handle } } },
  })
  await lifecycle.start()
  let cookie
  async function send(method, path, payload, headers = {}) {
    return app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...headers } })
  }
  async function call(method, path, payload, status = 200) {
    const response = await send(method, path, payload)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const login = await send('POST', '/auth/bootstrap', { code, username: 'Owner', password: 'test-only-test-build-password' })
  cookie = login.headers['set-cookie'].split(';')[0]
  const octets = { 'content-type': 'application/octet-stream' }
  const at = '/extensions/test-builds'
  const file = 'buses.haku'
  async function check(files, status = 200) {
    const response = await send('POST', `${at}/check`, Buffer.isBuffer(files) ? files : packExtensionFile(files), octets)
    assert.equal(response.statusCode, status, response.body)
    return status === 200 ? v1ExtensionTestBuildCheckSchema.parse(response.json()) : response.json()
  }
  async function upload(files, { status = 201, allow = true, digest = sha256(files.get('haku-extension.json')) } = {}) {
    const query = new URLSearchParams({ file, manifestDigest: digest, ...(allow ? { allowRuntime: 'true' } : {}) })
    const response = await send('POST', `${at}?${query}`, packExtensionFile(files), octets)
    assert.equal(response.statusCode, status, response.body)
    return status === 201 ? v1ExtensionActivationSchema.parse(response.json()) : response.json()
  }
  const developer = (enabled = true) => call('PUT', '/extensions/developer-mode', { enabled })
  const list = async () => v1ExtensionInstalledListSchema.parse(await call('GET', '/extensions/installed')).items
  async function installPublished(version) {
    if (!(await call('GET', '/extensions/sources')).items.length) await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
    const { githubId, commit, manifestDigest } = await call('GET', `/extensions/catalog/release?repository=${repository}&version=${version}`)
    return (await call('POST', '/extensions/installed', { repository, version, githubId, commit, manifestDigest, allowRuntime: true }, 201)).extension
  }
  async function takePublished(extension, expectedVersion, status = 200) {
    const { update } = await call('GET', `/extensions/installed/${extension.id}/update`)
    const { version, githubId, commit, manifestDigest } = update
    return { update, result: await call('PUT', `/extensions/installed/${extension.id}/release`, { version, githubId, commit, manifestDigest, expectedVersion, allowRuntime: true }, status) }
  }
  const rows = async (sql, values) => (await pool.query(sql, values)).rows
  async function until(poll) {
    for (let tick = 0; tick < 400; tick++) {
      if (await poll()) return
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }
  return { github, send, call, check, upload, developer, list, installPublished, takePublished, rows, until, octets, updates, pool }
}

test('uploads need the Owner and Developer mode, and only take a real extension file', options, async t => {
  const { send, call, check, upload, developer, list, rows, octets } = await server(t)
  assert.deepEqual(await call('GET', '/extensions/developer-mode'), { enabled: false })
  assert.equal((await check(release(), 409)).code, 'DEVELOPER_MODE_OFF')
  assert.equal((await upload(release(), { status: 409 })).code, 'DEVELOPER_MODE_OFF')
  assert.deepEqual(await developer(), { enabled: true })
  assert.deepEqual(await call('GET', '/extensions/developer-mode'), { enabled: true })
  assert.equal((await send('POST', '/extensions/test-builds/check', packExtensionFile(release()), { ...octets, cookie: '' })).statusCode, 401)

  assert.equal((await check(Buffer.from('hello'), 422)).code, 'INVALID_EXTENSION_FILE')
  assert.equal((await send('POST', '/extensions/test-builds/check', { hello: 1 })).statusCode, 415)
  assert.equal((await send('POST', '/extensions/test-builds/check', Buffer.alloc(extensionFileMaxBytes + 1), octets)).statusCode, 413)
  const newer = await check(release({ haku: '0.3.0' }), 422)
  assert.deepEqual([newer.code, newer.needsHaku], ['INCOMPATIBLE_EXTENSION', '0.3.0'])
  const broken = await check(release({ widgets: [{ ...widget(), layouts: [] }] }), 422)
  assert.equal(broken.code, 'INVALID_EXTENSION_ARTIFACT')
  assert.match(broken.issues[0].path, /^\/release\/0\.widget\.json/)
  // Even a file that says it comes from Haku's own repository can't take the place of what comes with Haku.
  assert.equal((await check(release({ id: 'haku.immich', from: 'satorusaka/haku', widgets: [], module: moduleWriting('x'), capabilities: [] }), 422)).code, 'EXTENSION_ID_RESERVED')
  assert.equal((await upload(release(), { status: 409, digest: 'a'.repeat(64) })).code, 'EXTENSION_RELEASE_CHANGED')
  assert.deepEqual(await list(), [])

  // Turning it off keeps what is installed and refuses the next file.
  await upload(release())
  await developer(false)
  assert.equal((await list()).length, 1)
  assert.equal((await check(release(), 409)).code, 'DEVELOPER_MODE_OFF')
  assert.deepEqual((await rows("SELECT action FROM haku_v1.audit_history WHERE action LIKE 'extension.%' ORDER BY sequence")).map(row => row.action),
    ['extension.developer-mode', 'extension.test-build', 'extension.developer-mode'])
})

test('a check shows what the file holds and stores nothing', options, async t => {
  const { check, developer, rows } = await server(t)
  await developer()
  const icon = await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0b8f5a' } }).png().toBuffer()
  const found = await check(release({ module: moduleWriting('test'), icon }))
  assert.deepEqual([found.version, found.repository, found.replaces, found.displayIds, found.widgets.length], ['1.0.0', repository, null, [], 1])
  assert.deepEqual(found.runtimeWidening.map(item => item.kind), ['code'])
  assert.match(found.icon, /^data:image\/webp;base64,/)
  for (const table of ['extensions', 'extension_releases', 'extension_capabilities', 'audit_history']) {
    const [{ count }] = await rows(`SELECT count(*)::int AS count FROM haku_v1.${table}${table === 'audit_history' ? " WHERE action = 'extension.test-build'" : ''}`)
    assert.equal(count, 0, table)
  }
})

test('a test build changes freely under one version, until that version is published over it', options, async t => {
  const { github, check, upload, developer, list, call, takePublished, rows } = await server(t)
  await developer()
  assert.equal((await upload(release({ module: moduleWriting('a') }), { status: 422, allow: false })).code, 'RUNTIME_CONSENT_REQUIRED')
  const first = await upload(release({ module: moduleWriting('a') }))
  assert.deepEqual([first.extension.activeVersion, first.extension.previousVersion, first.extension.githubId, first.extension.testBuild.file, first.release.commit],
    ['1.0.0', null, null, 'buses.haku', null])
  const { id } = first.extension
  const [active] = await list()
  assert.equal(active.testBuild.file, 'buses.haku')
  v1ExtensionDetailSchema.parse(await call('GET', '/extensions/installed/' + id))
  assert.deepEqual((await call('GET', '/widgets?limit=100')).items.map(item => item.extension), [{ id, title: 'Buses', version: '1.0.0' }])
  assert.deepEqual(await call('GET', `/extensions/installed/${id}/update`), { update: null }, 'Its repository has no release, or doesn’t exist.')
  assert.equal((await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.0.0' }, 409)).code, 'EXTENSION_NO_ROLLBACK')

  // The same version again, with another widget and another schema. Nothing new asked for, so no consent.
  const second = release({ module: moduleWriting('b'), widgets: [widget({ label: 'Next buses' })], capabilities: [arrivals(99)] })
  assert.deepEqual((await check(second)).replaces, { id, version: '1.0.0', testBuild: true })
  await upload(second, { allow: false })
  await upload(second, { allow: false })
  assert.equal((await rows('SELECT version FROM haku_v1.extension_releases')).length, 1, 'Earlier test builds aren’t kept.')
  assert.equal((await call('GET', '/capabilities')).items[0].report.properties.count.maximum, 99)
  assert.equal((await call('GET', '/widgets?limit=100')).items[0].title, 'Next buses')
  assert.deepEqual((await check(release({ from: 'someone/else' }), 409)).code, 'EXTENSION_SOURCE_CONFLICT')

  // Published as the same version, with a schema neither test build had.
  github.publish('1.0.0', { module: moduleWriting('c'), widgets: [widget({ label: 'Published' })], capabilities: [arrivals(20)] })
  const { update, result } = await takePublished(first.extension, '1.0.0')
  assert.deepEqual(update.runtimeWidening.map(item => item.kind), ['code'], 'The published version asks for itself: nothing was approved before the test builds.')
  assert.deepEqual([result.extension.activeVersion, result.extension.githubId, result.extension.testBuild, result.extension.previousVersion], ['1.0.0', '404', null, null])
  assert.equal((await call('GET', '/capabilities')).items[0].report.properties.count.maximum, 20)
  assert.equal((await call('GET', '/widgets?limit=100')).items[0].title, 'Published')
  assert.deepEqual(await rows('SELECT version FROM haku_v1.extension_releases'), [{ version: '1.0.0' }])

  // A published schema is final, for test builds too.
  assert.equal((await check(release({ version: '1.1.0', capabilities: [arrivals(21)] }), 409)).code, 'EXTENSION_CAPABILITY_CHANGED')
  // A test build identical to the published widget and one that isn't share its version number.
  await upload(release({ widgets: [widget({ label: 'Published' })], capabilities: [arrivals(20)] }))
  await upload(release({ widgets: [widget({ label: 'Changed' })], capabilities: [arrivals(20)] }))
  assert.equal((await call('GET', '/widgets?limit=100')).items[0].title, 'Changed')
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.0.0' })
  assert.equal((await call('GET', '/widgets?limit=100')).items[0].title, 'Published')
  // Removing a test build leaves the published version installable again.
  await upload(release({ version: '1.3.0', capabilities: [arrivals(20)] }))
  await call('DELETE', '/extensions/installed/' + id, undefined, 204)
  assert.deepEqual(await rows('SELECT version FROM haku_v1.extension_releases'), [{ version: '1.0.0' }])
})

test('going back restores the published version, its data and what the Owner had allowed', options, async t => {
  const { github, call, check, upload, developer, list, installPublished, takePublished, rows, until, updates } = await server(t)
  const network = [{ host: 'api.example-transit.net', purpose: 'Arrivals' }]
  github.publish('1.0.0', { module: moduleWriting('published') })
  const { id } = await installPublished('1.0.0')
  const connect = name => call('POST', '/integrations', { name, kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: id, settings: { accountKey: 'k' } }, 201)
  const connection = await connect('Buses')
  const ready = async () => until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  await ready()
  const grant = async () => (await rows('SELECT publisher, runtime, approved_version, approved_at FROM haku_v1.integration_grants WHERE integration_id = $1', [connection.id]))[0]
  const data = async () => (await rows('SELECT envelope FROM haku_v1.runtime_module_store WHERE integration_id = $1', [connection.id])).map(row => row.envelope)
  const before = { grant: await grant(), data: await data() }
  assert.equal(before.data.length, 1)

  await developer()
  // The first test build asks for everything again, though it wants nothing new.
  const plain = release({ version: '1.1.0', module: moduleWriting('one') })
  const found = await check(plain)
  assert.deepEqual([found.replaces, found.runtimeWidening.map(item => item.kind)], [{ id, version: '1.0.0', testBuild: false }, ['code']])
  assert.equal((await upload(plain, { status: 422, allow: false })).code, 'RUNTIME_CONSENT_REQUIRED')
  await upload(plain)
  await until(async () => JSON.stringify(await data()) !== JSON.stringify(before.data))
  await ready()
  // The next one only when it wants more.
  const wider = release({ version: '1.1.0', module: moduleWriting('two'), runtime: { network } })
  assert.deepEqual((await check(wider)).runtimeWidening, [{ kind: 'host', text: 'Connects to api.example-transit.net' }])
  await upload(wider)
  await ready()
  const added = await connect('Added while testing')

  // Haku never updates a test build on its own, or offers it as an update.
  github.publish('1.0.1', { module: moduleWriting('patch') })
  await updates.tick()
  await call('POST', `/extensions/installed/${id}/check`)
  assert.equal((await list())[0].update.candidate, null)
  assert.equal((await list())[0].previousVersion, '1.0.0')

  const back = v1ExtensionActivationSchema.parse(await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.1.0' }))
  assert.deepEqual([back.extension.activeVersion, back.extension.previousVersion, back.extension.testBuild], ['1.0.0', null, null])
  assert.deepEqual(await grant(), before.grant)
  await until(async () => (await data()).length === 1)
  const [other] = await rows('SELECT runtime, approved_version FROM haku_v1.integration_grants WHERE integration_id = $1', [added.id])
  assert.deepEqual([other.runtime.network, other.approved_version], [[], '1.0.0'], 'A connection added to the test build keeps only what the published version may do.')
  assert.deepEqual((await list())[0].update.skipped, [])
  assert.equal((await rows('SELECT 1 FROM haku_v1.extension_published_grants')).length, 0)
  await updates.tick()
  assert.equal((await list())[0].update.candidate.version, '1.0.1', 'Updates carry on from the published version.')

  // Installing a newer published version from a test build compares it with what was allowed before testing.
  await upload(wider)
  github.publish('1.2.0', { module: moduleWriting('new'), runtime: { network } })
  await call('POST', `/extensions/installed/${id}/check`)
  const { update, result } = await takePublished({ id }, '1.1.0')
  assert.deepEqual(update.runtimeWidening, [{ kind: 'host', text: 'Connects to api.example-transit.net' }])
  assert.deepEqual([result.extension.activeVersion, result.extension.previousVersion], ['1.2.0', '1.0.0'])
  assert.equal((await grant()).approved_version, '1.2.0')
})

test('going back puts back the data of before the first test build', options, async t => {
  const { github, call, upload, developer, installPublished, rows, until, pool } = await server(t)
  // Writes only when its store is empty, so what it finds is what it was given.
  const keeps = mark => moduleWriting(mark).replace("await ctx.store.set('mark'", "if (!(await ctx.store.get('mark'))) await ctx.store.set('mark'")
  github.publish('1.0.0', { module: keeps('published') })
  const { id } = await installPublished('1.0.0')
  const connection = await call('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: id, settings: { accountKey: 'k' } }, 201)
  const data = async () => (await rows('SELECT envelope FROM haku_v1.runtime_module_store')).map(row => row.envelope)
  await until(async () => (await data()).length === 1)
  const before = await data()
  await developer()
  // The same storageVersion doesn't keep a test build's data.
  for (const mark of ['one', 'two']) {
    await upload(release({ version: '1.1.0', module: moduleWriting(mark) }))
    await until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  }
  assert.notDeepEqual(await data(), before)
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.1.0' })
  await until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  assert.deepEqual(await data(), before)

  // A connection that had stored nothing goes back to nothing.
  await pool.query('DELETE FROM haku_v1.runtime_module_store')
  await upload(release({ version: '1.1.0', module: moduleWriting('three') }))
  await until(async () => (await data()).length === 1)
  const tested = await data()
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.1.0' })
  await until(async () => (await data()).length === 1)
  assert.notDeepEqual(await data(), tested)
})

test('a test build changes displays right away, and is refused when one can’t take it', options, async t => {
  const { call, check, upload, developer, rows } = await server(t)
  await developer()
  const { extension } = await upload(release())
  const [definition] = (await call('GET', '/widgets?limit=100')).items
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const display = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${display.id}/draft`)
  const instanceId = randomUUID()
  configuration.pages[0].widgets.push({ id: instanceId, definitionId: definition.id, settings: {}, bindings: {} })
  configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', `/displays/${display.id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${display.id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)

  const next = release({ widgets: [widget({ label: 'Changed' })] })
  assert.deepEqual((await check(next)).displayIds, [display.id])
  assert.deepEqual((await upload(next)).affectedDisplayIds, [display.id])
  const shown = async () => (await rows(`
    SELECT version.artifact ->> 'title' AS title FROM haku_v1.displays AS display
    JOIN haku_v1.display_revision_widgets AS widget ON widget.display_id = display.id AND widget.revision_id = display.active_revision_id
    JOIN haku_v1.widget_versions AS version ON version.id = widget.version_id WHERE display.id = $1`, [display.id]))[0].title
  assert.equal(await shown(), 'Changed')

  const refused = release({ widgets: [widget({ label: 'Small', footprint: '2x2' })] })
  for (const problem of [await check(refused, 409), await upload(refused, { status: 409 })]) {
    assert.deepEqual([problem.code, problem.affectedDisplayIds], ['EXTENSION_UPDATE_BLOCKED', [display.id]])
  }
  assert.equal(await shown(), 'Changed')
  assert.equal((await call('GET', '/extensions/installed/' + extension.id)).extension.activeVersion, '1.0.0')
})

/** Publishes a display that shows the extension's widget once, 4×2. */
async function place(call, { settings = {}, bindings = {} } = {}) {
  const [definition] = (await call('GET', '/widgets?limit=100')).items
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const display = await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const { configuration } = await call('GET', `/displays/${display.id}/draft`)
  const instanceId = randomUUID()
  configuration.pages[0].widgets.push({ id: instanceId, definitionId: definition.id, settings, bindings })
  configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', `/displays/${display.id}/draft`, { expectedVersion: 0, configuration })
  await call('POST', `/displays/${display.id}/publications`, { expectedVersion: 1, expectedRevisionId: null }, 201)
  return display
}

test('a test build restarts its connections only when what they run changed', options, async t => {
  const { call, upload, developer, rows, until } = await server(t)
  await developer()
  const { extension } = await upload(release({ module: moduleWriting('one') }))
  const connection = await call('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k' } }, 201)
  const ready = () => until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  const generation = async () => (await rows('SELECT connection_generation AS id FROM haku_v1.integrations'))[0].id
  await ready()
  const before = await generation()
  const widgets = [widget({ label: 'Next buses' })]
  assert.deepEqual((await upload(release({ module: moduleWriting('one'), widgets }))).integrationIds, [])
  assert.equal(await generation(), before)
  for (const about of [{ module: moduleWriting('two') }, { module: moduleWriting('two'), runtime: { refreshSeconds: 30 } }, { module: moduleWriting('two'), capabilities: [arrivals(20)] }]) {
    const last = await generation()
    assert.deepEqual((await upload(release({ widgets, ...about }))).integrationIds, [connection.id])
    await ready()
    assert.notEqual(await generation(), last)
  }
})

test('a setting or input that goes away and comes back keeps what the Owner chose', options, async t => {
  const { github, call, upload, developer, installPublished, rows, until } = await server(t)
  const shaped = (setting, input, label = 'Buses', kind = { kind: 'text', label: 'Note', default: '' }) => ({
    ...widget({ label }), settings: { [setting]: kind }, inputs: { [input]: { capability, optional: true } },
    layouts: [{ footprint: '4x2', root: { type: 'value', value: { ref: input + '.count' } } }],
  })
  const about = widgets => ({ module: moduleWriting('same'), widgets: [widgets] })
  github.publish('1.0.0', about(shaped('note', 'buses')))
  const { id } = await installPublished('1.0.0')
  const connection = await call('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: id, settings: { accountKey: 'k' } }, 201)
  await until(async () => (await call('GET', '/integrations/' + connection.id)).status === 'ready')
  const [resource] = await rows('SELECT id FROM haku_v1.resources')
  await call('PUT', `/integrations/${connection.id}/resources/${resource.id}/enabled`, { enabled: true })
  const chosen = { settings: { note: 'By the door' }, bindings: { buses: resource.id } }
  const display = await place(call, chosen)
  const now = async () => {
    const pick = ({ pages: [{ widgets: [{ settings, bindings }] }] }) => ({ settings, bindings })
    const [{ document }] = await rows('SELECT revision.document FROM haku_v1.displays AS display JOIN haku_v1.display_revisions AS revision ON revision.id = display.active_revision_id')
    return { published: pick(document), draft: pick((await call('GET', `/displays/${display.id}/draft`)).configuration) }
  }
  const all = { published: chosen, draft: chosen }, none = { published: { settings: {}, bindings: {} }, draft: { settings: {}, bindings: {} } }
  assert.deepEqual(await now(), all)

  await developer()
  await upload(release(about(shaped('remark', 'stops'))))
  assert.deepEqual(await now(), none)
  await upload(release(about(shaped('remark', 'stops', 'Another'))))
  // It has the name again, but takes something else.
  await upload(release(about(shaped('note', 'stops', 'Third', { kind: 'toggle', label: 'Note', default: false }))))
  assert.deepEqual(await now(), none)
  await upload(release(about(shaped('note', 'buses', 'Fourth'))))
  assert.deepEqual(await now(), all)
  assert.deepEqual(await rows('SELECT * FROM haku_v1.extension_kept_values'), [])

  // A device turned off since can't be chosen again, and doesn't refuse the build. It comes back with a later one.
  const enable = enabled => call('PUT', `/integrations/${connection.id}/resources/${resource.id}/enabled`, { enabled })
  await upload(release(about(shaped('remark', 'stops', 'Off'))))
  await enable(false)
  await upload(release(about(shaped('note', 'buses', 'Still off'))))
  assert.deepEqual((await now()).published, { settings: chosen.settings, bindings: {} })
  await enable(true)
  await upload(release(about(shaped('note', 'buses', 'On again'))))
  assert.deepEqual(await now(), all)

  // Going back restores it too, and keeps nothing aside.
  await upload(release(about(shaped('remark', 'stops', 'Fifth'))))
  assert.deepEqual(await now(), none)
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.0.0' })
  assert.deepEqual(await now(), all)
  assert.deepEqual(await rows('SELECT * FROM haku_v1.extension_kept_values'), [])
})

test('test builds take each other’s place in a display’s history', options, async t => {
  const { github, call, upload, developer, installPublished, rows } = await server(t)
  github.publish('1.0.0')
  const { id } = await installPublished('1.0.0')
  await place(call)
  const history = async () => (await rows('SELECT test_build FROM haku_v1.display_revisions ORDER BY published_at')).map(row => row.test_build)
  assert.deepEqual(await history(), [false])
  await developer()
  for (const label of ['One', 'Two', 'Three']) await upload(release({ widgets: [widget({ label })] }))
  assert.deepEqual(await history(), [false, true])
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.0.0' })
  assert.deepEqual(await history(), [false, false])
})

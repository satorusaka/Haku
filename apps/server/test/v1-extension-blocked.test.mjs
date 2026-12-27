// A community release found harmful (HAK-764): the community catalog names it, and the server stops its code, keeps its
// settings and widgets, tells the Owner, refuses to install it, and starts it again once the block is lifted or fixed.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { v1CommunityCatalogSchema, v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema, v1IntegrationSchema, v1NotificationFeedSchema } from '@haku/contracts'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { blockReason } from '../src/v1/modules/extensions/blocked.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { fakeGitHubExtensions, githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const repository = 'example-public/haku-buses', other = 'example-public/haku-trams'
const reason = 'Sends your API key to another server.'
const code = `globalThis.__module = {
  catalog: async () => [{ key: 'one', label: 'Stop', capabilities: ['example.buses.stop.v1'], order: 0 }],
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'example.buses.stop.v1', value: { stop: key } })),
}`

test('a block covers the named versions, or every one', () => {
  const blocks = [{ repository, versions: ['1.0.0'], reason }, { repository: other, reason: 'Withdrawn.' }]
  assert.equal(blockReason(blocks, repository, '1.0.0'), reason)
  assert.equal(blockReason(blocks, repository, '1.0.1'), undefined)
  assert.equal(blockReason(blocks, other, '9.9.9'), 'Withdrawn.')
  assert.deepEqual(v1CommunityCatalogSchema.parse({ formatVersion: 1, extensions: [] }).blocked, [])
  assert.equal(v1CommunityCatalogSchema.safeParse({ formatVersion: 1, extensions: [], blocked: [{ repository, reason: 'Two\nlines' }] }).success, false)
})

test('a blocked community release stops, says why, and runs again when the block is lifted or a fixed one is installed', { skip: !database, timeout: 90_000 }, async t => {
  const name = 'haku_blocked_' + randomBytes(8).toString('hex'), rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  const files = await mkdtemp(path.join(tmpdir(), 'haku-blocked-'))
  let pool, app, lifecycle, updates
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    await rm(files, { recursive: true, force: true })
    try { await dropTestDatabase(admin, name, name) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), name) } finally { await migration.close() }
  url.username = name
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })

  await mkdir(path.join(files, 'capabilities'))
  await writeFile(path.join(files, 'module.js'), code)
  await writeFile(path.join(files, 'capabilities/0.json'), JSON.stringify({
    name: 'example.buses.stop.v1', report: { type: 'object', required: ['stop'], properties: { stop: { type: 'string', maxLength: 64 } } }, actions: {},
  }))
  await writeFile(path.join(files, 'haku-extension.json'), JSON.stringify({
    formatVersion: 1, id: 'example.buses', title: 'Buses', repository, version: '1.0.0', compatibility: { serverMajor: 1 },
    widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: '' }], connection: { settings: [{ key: 'accountKey', label: 'Account key', secret: true }] },
    runtime: { module: { path: 'module.js', sha256: '' }, refreshSeconds: 15, network: [{ host: 'api.example.com', purpose: 'Arrivals' }], sendTo: { accountKey: ['api.example.com'] } },
  }))
  const directory = pathToFileURL(files + '/')
  const github = await fakeGitHubExtensions([{ directory }, { directory, version: '1.0.1' }], {
    community: { repository: 'example-public/community', entries: [{ repository, title: 'Buses', author: 'Kai', description: 'Bus times.', version: '1.0.0' }] },
  })
  let clock = Date.parse('2026-12-20T10:00:00+08:00')
  const anHour = () => { clock += 60 * 60_000 }
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 },
    extensions: { communityRepository: 'example-public/community', ...githubExtensions(github.read), updates: { now: () => clock, onReady: ready => { updates = ready } } },
  })
  await lifecycle.start()
  let cookie
  async function call(method, at, payload, status = 200) {
    const response = await app.inject({ method, url: '/api/v1' + at, payload, headers: { origin, 'x-haku-widget-format': '1', ...cookie && { cookie } } })
    assert.equal(response.statusCode, status, `${method} ${at} ${response.body}`)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  cookie = (await call('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-blocked-password' }, 201)).headers['set-cookie'].split(';')[0]
  await call('PUT', '/extensions/community', { enabled: true })
  const listed = async () => v1ExtensionBrowseSchema.parse(await body('GET', '/extensions/catalog')).items.length
  assert.equal(await listed(), 1)

  const release = await body('GET', `/extensions/catalog/release?repository=${repository}`)
  const { githubId, commit, manifestDigest } = release
  const approval = { repository, version: '1.0.0', githubId, commit, manifestDigest, allowRuntime: true }
  const { extension } = await body('POST', '/extensions/installed', approval, 201)
  assert.equal(extension.origin, 'community')
  const draft = { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k1' } }
  const connection = await body('POST', '/integrations', draft, 201)
  const integration = async () => v1IntegrationSchema.parse(await body('GET', `/integrations/${connection.id}`))
  async function becomes(status) {
    for (let turn = 0; turn < 400; turn++) {
      if ((await integration()).status === status) return
      await sleep(25)
    }
    assert.fail(`The connection is ${(await integration()).status}, not ${status}.`)
  }
  const update = async () => v1ExtensionInstalledListSchema.parse(await body('GET', '/extensions/installed')).items[0].update
  const notices = async () => v1NotificationFeedSchema.parse(await body('GET', '/notifications')).items.filter(item => item.kind === 'extensionBlocked')
  const actions = async () => (await pool.query("SELECT action FROM haku_v1.audit_history WHERE action LIKE 'extension.%block' ORDER BY at, id")).rows.map(row => row.action)
  await becomes('ready')
  await updates.tick()
  assert.equal((await update()).blocked, null)

  // Blocked, with the community catalog turned off since: read within the hour, and stopped there.
  await call('PUT', '/extensions/community', { enabled: false })
  github.state.blocked = [{ repository, versions: ['1.0.0'], reason }]
  await updates.tick()
  assert.equal((await update()).blocked, null)
  anHour()
  await updates.tick()
  await becomes('incompatible')
  assert.equal((await integration()).blocked, reason)
  assert.equal((await update()).blocked, reason)
  assert.deepEqual((await notices()).map(item => [item.extension.label, item.reason, item.unread]), [['Buses', reason, true]])
  assert.deepEqual(await actions(), ['extension.block'])
  // Nothing else runs its code either, and what the Owner entered is still there.
  assert.equal((await body('POST', '/integrations/test', draft, 409)).code, 'EXTENSION_BLOCKED')
  assert.equal((await pool.query('SELECT settings_envelope IS NOT NULL AS kept FROM haku_v1.integrations WHERE id = $1', [connection.id])).rows[0].kept, true)

  // While GitHub doesn't answer, it stays blocked.
  github.state.available = false
  anHour()
  await updates.tick()
  assert.equal((await update()).blocked, reason)
  github.state.available = true

  // Lifted: it starts again by itself.
  github.state.blocked = undefined
  await updates.tick()
  await becomes('ready')
  assert.deepEqual([(await integration()).blocked, (await update()).blocked, await notices()], [null, null, []])
  assert.deepEqual(await actions(), ['extension.block', 'extension.unblock'])

  // Blocked again. The fixed release the catalog has by then is offered, and installing it gets everything running.
  github.state.blocked = [{ repository, versions: ['1.0.0'], reason }]
  await call('PUT', '/extensions/community', { enabled: true })
  await updates.check(extension.id)
  await becomes('incompatible')
  assert.equal(await listed(), 0)
  github.state.catalogVersions[repository] = '1.0.1'
  await updates.check(extension.id)
  assert.equal((await update()).candidate.version, '1.0.1')
  const next = (await body('GET', `/extensions/installed/${extension.id}/update`)).update
  await body('PUT', `/extensions/installed/${extension.id}/release`, {
    expectedVersion: '1.0.0', version: '1.0.1', githubId: next.githubId, commit: next.commit, manifestDigest: next.manifestDigest, allowRuntime: true,
  })
  await becomes('ready')
  assert.equal((await update()).blocked, null)

  // There is no going back to the blocked one, nor installing it again.
  const refused = await body('POST', `/extensions/installed/${extension.id}/rollback`, { expectedVersion: '1.0.1' }, 409)
  assert.deepEqual([refused.code, refused.reason], ['EXTENSION_BLOCKED', reason])
  await call('GET', `/extensions/installed/${extension.id}/release?version=1.0.0`, undefined, 409)
  await call('DELETE', '/extensions/installed/' + extension.id, undefined, 204)
  assert.equal((await body('POST', '/extensions/installed', approval, 409)).code, 'EXTENSION_BLOCKED')

  // The Owner's own repository is their call: added by hand, a blocked release installs and keeps running.
  github.state.blocked = [{ repository, reason }]
  await updates.tick()
  await call('PUT', '/extensions/community', { enabled: false })
  await body('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const mine = await body('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.1`)
  const own = (await body('POST', '/extensions/installed', { ...approval, version: '1.0.1', commit: mine.commit, manifestDigest: mine.manifestDigest }, 201)).extension
  assert.equal(own.origin, 'own')
  anHour()
  await updates.tick()
  assert.equal((await update()).blocked, null)
})

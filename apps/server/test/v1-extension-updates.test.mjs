// Automatic extension updates (HAK-393, doc 13 in P-HAK-8): the daily check, the gates that make an update wait for
// the Owner, the cooling-off period and the 3–5 AM window, the watch that rolls a broken update back, skips, policies,
// and the notification tray. The server's clock is the test's, so a day passes in a line.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { hourIn, inQuietWindow, majorChange, minorChange, settingsChange } from '../src/v1/modules/extensions/updates.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-extension-updates-password'
const repository = 'example-public/buses'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
const arrivals = {
  name: 'example.buses.arrivals.v1',
  report: { type: 'object', required: ['stop'], properties: { stop: { type: 'string', maxLength: 64 } } },
  actions: {},
}
// The working release keeps a value in its store the first time; the broken one overwrites it (HAK-513).
const working = `globalThis.__module = {
  catalog: async ctx => {
    if (!(await ctx.store.get('format'))) await ctx.store.set('format', 'old');
    return [{ key: '59009', label: 'Stop next door', capabilities: ['example.buses.arrivals.v1'], order: 0 }];
  },
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'example.buses.arrivals.v1', value: { stop: key } })),
}`
const broken = `globalThis.__module = {
  catalog: async ctx => { await ctx.store.set('format', 'new'); throw new Error('This release is broken.') },
  refresh: async () => [],
}`
const settings = [{ key: 'accountKey', label: 'Account key', secret: true }]

test('versions, settings and the quiet window decide what may update on its own', () => {
  assert.equal(majorChange('1.4.0', '2.0.0'), true)
  assert.equal(majorChange('1.4.0', '1.9.3'), false)
  assert.equal(majorChange('0.3.1', '0.4.0'), true, 'For 0.x versions a minor bump is the major one.')
  assert.equal(majorChange('0.3.1', '0.3.9'), false)
  assert.equal(minorChange('1.4.0', '1.5.0'), true, 'A feature release waits; only fixes apply on their own (HAK-514).')
  assert.equal(minorChange('1.4.0', '1.4.7'), false)
  assert.equal(minorChange('1.4.0', '2.0.0'), false)
  const manifest = list => ({ connection: { settings: list } })
  assert.equal(settingsChange(manifest(settings), manifest(settings)), false)
  assert.equal(settingsChange(manifest(settings), manifest([...settings, { key: 'stop', label: 'Stop' }])), true, 'a new required setting')
  assert.equal(settingsChange(manifest(settings), manifest([...settings, { key: 'stop', label: 'Stop', required: false }])), false)
  assert.equal(settingsChange(manifest(settings), manifest([])), true, 'a removed setting')
  assert.equal(settingsChange(manifest([{ key: 'n', label: 'N' }]), manifest([{ key: 'n', label: 'N', type: 'number' }])), true, 'a retyped setting')
  const at = Date.parse('2026-12-19T19:30:00Z')
  assert.equal(hourIn(at, 'Asia/Singapore'), 3)
  assert.equal(inQuietWindow(at, 'Asia/Singapore'), true)
  assert.equal(inQuietWindow(at, 'Europe/London'), false)
  assert.equal(inQuietWindow(Date.parse('2026-12-19T21:00:00Z'), 'Asia/Singapore'), false, 'The window ends at 5 AM.')
  assert.equal(hourIn(at, 'Not/AZone'), new Date(at).getHours(), 'An unknown zone falls back to the server\'s own.')
})

function githubFixture() {
  const files = new Map()
  const published = []
  const capability = jsonBytes(arrivals)
  files.set(`/repos/${repository}`, { id: 404, full_name: repository, private: false, default_branch: 'main' })
  function publish(version, { code = working, runtime = {}, connectionSettings = settings } = {}) {
    const sha = randomBytes(20).toString('hex')
    const module = Buffer.from(code)
    const manifest = {
      formatVersion: 1, id: 'example.buses', title: 'Buses', repository, version, compatibility: { serverMajor: 1 },
      widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: sha256(capability) }],
      connection: { settings: connectionSettings },
      runtime: { module: { path: 'runtime/module.js', sha256: sha256(module) }, refreshSeconds: 15, ...runtime },
    }
    files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(module))
    files.set(`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(capability))
    files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
    files.set(`/repos/${repository}/contents/haku-extension.json?ref=v${version}`, fromFile(jsonBytes(manifest)))
    files.set(`/repos/${repository}/git/ref/tags/v${version}`, { ref: `refs/tags/v${version}`, object: { type: 'commit', sha } })
    if (!published.includes(version)) published.unshift(version)
  }
  function remove(version) {
    published.splice(published.indexOf(version), 1)
    files.delete(`/repos/${repository}/git/ref/tags/v${version}`)
    files.delete(`/repos/${repository}/contents/haku-extension.json?ref=v${version}`)
  }
  async function read(path) {
    if (path === `/repos/${repository}/releases?per_page=30`) {
      return published.map(version => ({ tag_name: 'v' + version, draft: false, prerelease: false, published_at: null }))
    }
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
  const state = { reads: 0, available: true }
  return { state, publish, remove, read: async path => {
    state.reads++
    if (!state.available) throw new HttpReadError('unreachable')
    return read(path)
  } }
}

test('extensions update on their own when it is safe, wait for the Owner when not, and roll back a broken update', { skip: !database, timeout: 120_000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_extension_updates_' + suffix
  const role = 'haku_extension_updates_' + suffix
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

  const github = githubFixture()
  github.publish('1.0.0')
  // Haku's clock starts on a Sunday, 10 AM in Singapore. The dates below are moved on by whole weeks so that Sunday is
  // never in the past: the tray reads the real clock and drops what is over a week old.
  const start = Date.parse('2026-12-20T10:00:00+08:00'), week = 7 * 86_400_000
  const moved = Math.max(0, Math.ceil((Date.now() - start) / week)) * week
  let clock = start + moved
  const at = text => { clock = Date.parse(text) + moved }
  const iso = text => new Date(Date.parse(text) + moved).toISOString()
  let updates
  // What the connection's counters say (HAK-515); the real ones come from the integration lifecycle.
  let counters = { rejectedReports: 0, budgetHits: 0 }
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 },
    extensions: { ...githubExtensions(github.read), updates: { now: () => clock, onReady: handle => { updates = handle }, health: async () => counters } },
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
    for (let tick = 0; tick < 600; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }

  await owner('PUT', '/household/location', { label: 'Home', latitude: 1.35214, longitude: 103.81987, timeZone: 'Asia/Singapore' })
  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const preview = await owner('GET', '/extensions/catalog/release?repository=' + repository + '&version=1.0.0')
  const { version, manifestDigest, githubId, commit } = preview
  const extension = (await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)).extension
  const path = `/extensions/installed/${extension.id}`
  const connection = await owner('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { accountKey: 'k1' } }, 201)
  const status = async () => (await owner('GET', `/integrations/${connection.id}`)).status
  await waitFor(async () => await status() === 'ready')

  const state = async () => (await owner('GET', '/extensions/installed')).items[0]
  const tray = async () => (await owner('GET', '/notifications')).items.filter(item => item.kind.startsWith('extension'))
  // From the Owner's own repository, so it notifies by default whatever the household's rule (HAK-514).
  assert.deepEqual((await state()).update, { policy: 'notify', override: null, outdated: false, blocked: null, checkedAt: null, problem: null, skipped: [], candidate: null, watchUntil: null, lastEvent: null })
  assert.deepEqual(await owner('GET', '/extensions/update-policy'), { policy: 'automatic' })
  assert.deepEqual(Object.values(await owner('PUT', path + '/update-policy', { policy: 'automatic' })).slice(0, 2), ['automatic', 'automatic'])

  // 1.0.1 asks for nothing new. The daily check finds it; it applies only after a day, in the 3–5 AM window.
  github.publish('1.0.1')
  await updates.tick()
  let found = (await state()).update
  assert.equal(found.checkedAt, new Date(clock).toISOString())
  assert.deepEqual(found.candidate, { version: '1.0.1', seenAt: new Date(clock).toISOString(), waiting: null, appliesAfter: iso('2026-12-21T02:00:00Z') })
  assert.deepEqual(await tray(), [], 'An update that will apply on its own isn\'t news yet.')
  // The check already read what the Updates page shows (HAK-774), so opening it needs nothing from GitHub.
  github.state.reads = 0
  github.state.available = false
  assert.deepEqual((await owner('GET', '/extensions/releases?repository=' + repository)).items.map(item => item.version), ['1.0.1', '1.0.0'])
  const offered = (await owner('GET', path + '/update')).update
  assert.deepEqual([offered.version, offered.capabilities.length], ['1.0.1', 1])
  assert.deepEqual(await owner('GET', path + '/update-impact?version=1.0.1'), { displays: [] })
  assert.equal(github.state.reads, 0)
  assert.ok((await pool.query('SELECT count(*)::int AS n FROM haku_v1.github_reads')).rows[0].n >= 4, 'It is there after a restart too.')
  github.state.available = true
  at('2026-12-21T03:30:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.0', 'Inside the window, but not a day old yet.')
  at('2026-12-21T11:00:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.0', 'A day old, but outside the window.')
  at('2026-12-22T03:30:00+08:00')
  await updates.tick()
  found = await state()
  assert.equal(found.activeVersion, '1.0.1')
  assert.equal(found.update.candidate, null)
  assert.equal(found.update.watchUntil, iso('2026-12-21T20:30:00Z'))
  assert.deepEqual([found.update.lastEvent.kind, found.update.lastEvent.from, found.update.lastEvent.to], ['updated', '1.0.0', '1.0.1'])
  assert.deepEqual((await tray()).map(item => [item.kind, item.from, item.to, item.extension.label]), [['extensionUpdated', '1.0.0', '1.0.1', 'Buses']])
  const { rows: audit } = await pool.query("SELECT actor_type, result FROM haku_v1.audit_history WHERE action = 'extension.update'")
  assert.deepEqual(audit, [{ actor_type: 'system', result: 'success' }])
  // It works, so the watch ends quietly after the hour.
  await waitFor(async () => await status() === 'ready')
  at('2026-12-22T03:45:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.1')
  at('2026-12-22T04:31:00+08:00')
  await updates.tick()
  assert.equal((await state()).update.watchUntil, null)

  // 1.0.2 breaks the connection. Haku rolls back once the grace period is over, and skips that version.
  const stored = async () => (await pool.query("SELECT envelope FROM haku_v1.runtime_module_store WHERE key = 'format'")).rows.map(row => row.envelope)
  const before = await stored()
  assert.equal(before.length, 1)
  github.publish('1.0.2', { code: broken })
  const checked = await owner('POST', path + '/check'); assert.equal(checked.candidate?.version, '1.0.2', JSON.stringify(checked))
  at('2026-12-23T04:35:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.2')
  await waitFor(async () => await status() === 'offline')
  assert.notDeepEqual(await stored(), before, 'The new code wrote to the store.')
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.runtime_module_store_snapshots')).rows[0].n, 1)
  at('2026-12-23T04:40:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.2', 'Not judged before the grace period ends.')
  at('2026-12-23T04:46:00+08:00')
  await updates.tick()
  found = await state()
  assert.equal(found.activeVersion, '1.0.1')
  assert.deepEqual(found.update.skipped, ['1.0.2'])
  assert.deepEqual([found.update.lastEvent.kind, found.update.lastEvent.from, found.update.lastEvent.to], ['rolledBack', '1.0.2', '1.0.1'])
  assert.equal((await tray())[0].kind, 'extensionRolledBack')
  assert.deepEqual(await stored(), before, 'Rolling back restores what the older code had stored.')
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.runtime_module_store_snapshots')).rows[0].n, 0)
  await waitFor(async () => await status() === 'ready')
  assert.equal((await owner('POST', path + '/check')).candidate, null, 'A skipped version isn\'t offered again.')
  assert.deepEqual((await owner('GET', path + '/update')).update, null)

  // 1.1.0 asks for more, so it waits for the Owner and the tray says why.
  github.publish('1.1.0', { runtime: { network: [{ host: 'api.example-transit.net', purpose: 'Service alerts' }] } })
  found = await owner('POST', path + '/check')
  assert.deepEqual([found.candidate.version, found.candidate.waiting, found.candidate.appliesAfter], ['1.1.0', 'permissions', null])
  assert.deepEqual((await tray()).filter(item => item.kind === 'extensionUpdateAvailable').map(item => [item.version, item.reason]), [['1.1.0', 'permissions']])
  at('2026-12-25T03:40:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.1', 'An update that waits for the Owner never applies on its own.')

  // A tag moved to other code while the update waits: it stays for the Owner to look at, even after its reason goes.
  github.publish('1.1.0', { runtime: { network: [{ host: 'api.example-transit.net', purpose: 'Service alerts' }] } })
  assert.equal((await owner('POST', path + '/check')).candidate.waiting, 'releaseChanged')

  // A new major version waits too; the Owner skips it, and the check goes back to what's left.
  github.publish('2.0.0')
  assert.equal((await owner('POST', path + '/check')).candidate.waiting, 'major')
  found = await owner('POST', path + '/skips', { version: '2.0.0' })
  assert.deepEqual([found.skipped, found.candidate], [['1.0.2', '2.0.0'], null])
  assert.equal((await owner('POST', path + '/check')).candidate.version, '1.1.0')
  found = await owner('DELETE', path + '/skips/2.0.0')
  assert.deepEqual(found.skipped, ['1.0.2'])

  // A release found and then deleted is news for the Owner, not something to forget quietly.
  github.remove('2.0.0')
  github.remove('1.1.0')
  github.publish('1.0.3')
  found = await owner('POST', path + '/check')
  assert.deepEqual([found.candidate.version, found.candidate.waiting], ['1.1.0', 'releaseRemoved'], 'An older release doesn\'t hide that.')
  github.publish('1.1.1')
  found = await owner('POST', path + '/check')
  assert.deepEqual([found.candidate.version, found.candidate.waiting], ['1.1.1', 'minor'], 'A newer release replaces it; it adds features, so it waits.')
  assert.deepEqual((await tray()).filter(item => item.kind === 'extensionUpdateAvailable').map(item => [item.version, item.reason]), [['1.1.1', 'minor']])

  // A new required setting waits for the Owner.
  github.publish('1.1.2', { connectionSettings: [...settings, { key: 'stop', label: 'Stop code' }] })
  assert.equal((await owner('POST', path + '/check')).candidate.waiting, 'settings')

  // The 1.1 line is withdrawn; the Owner dismisses it, and a patch release is found.
  github.remove('1.1.1')
  github.remove('1.1.2')
  github.publish('1.0.4')
  assert.equal((await owner('POST', path + '/check')).candidate.waiting, 'releaseRemoved')
  await owner('POST', path + '/skips', { version: '1.1.2' })
  found = (await owner('POST', path + '/check')).candidate
  assert.deepEqual([found.version, found.waiting], ['1.0.4', null])

  // "Notify me": the default for the Owner's own repositories, whatever the household's rule. Under it any update waits.
  assert.deepEqual(await owner('PUT', '/extensions/update-policy', { policy: 'automatic' }), { policy: 'automatic' })
  found = await owner('PUT', path + '/update-policy', { policy: null })
  assert.deepEqual([found.policy, found.override, found.candidate.appliesAfter], ['notify', null, null])
  assert.deepEqual((await tray()).filter(item => item.kind === 'extensionUpdateAvailable').map(item => [item.version, item.reason]), [['1.0.4', null]])
  at('2026-12-28T03:40:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.1')
  found = await owner('PUT', path + '/update-policy', { policy: 'automatic' })
  assert.deepEqual([found.policy, found.override], ['automatic', 'automatic'])
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.4', 'The extension\'s own rule wins.')

  // The Owner rolling back skips the version rolled back from, like Haku does.
  await owner('POST', path + '/rollback', { expectedVersion: '1.0.4' })
  found = await state()
  assert.deepEqual([found.activeVersion, found.update.skipped, found.update.watchUntil], ['1.0.1', ['1.0.2', '1.0.4', '1.1.2'], null])
  const { rows: actors } = await pool.query("SELECT actor_type, action FROM haku_v1.audit_history WHERE action LIKE 'extension.%' ORDER BY sequence")
  assert.deepEqual(actors.filter(row => row.actor_type === 'system').map(row => row.action), ['extension.update', 'extension.update', 'extension.rollback', 'extension.update'])

  // 1.0.6 still connects, but its module keeps running out of budget: that counts as broken too (HAK-515).
  github.publish('1.0.6')
  await waitFor(async () => await status() === 'ready')
  assert.equal((await owner('POST', path + '/check')).candidate.version, '1.0.6')
  at('2026-12-30T03:30:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.6')
  await waitFor(async () => await status() === 'ready')
  at('2026-12-30T03:45:00+08:00')
  await updates.tick()
  assert.equal((await state()).activeVersion, '1.0.6', 'A working update with clean counters stays.')
  counters = { rejectedReports: 0, budgetHits: 5 }
  at('2026-12-30T03:50:00+08:00')
  await updates.tick()
  found = await state()
  assert.deepEqual([found.activeVersion, found.update.lastEvent.kind, found.update.lastEvent.from], ['1.0.1', 'rolledBack', '1.0.6'])
})

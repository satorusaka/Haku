// Moving a Home Assistant connection to the bundled extension that replaces the built-in one, and back (HAK-573): the
// connection, its resources, settings and controls stay the same, and nobody signs in again.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { readBundledExtensions, syncBundledExtension } from '../src/v1/modules/extensions/bundled.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { homeAssistantExtensionOn, switchHomeAssistant } from '../src/v1/modules/integrations/home-assistant-switch.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(poll, what) {
  for (let tick = 0; tick < 400; tick++) {
    const result = await poll()
    if (result) return result
    await sleep(25)
  }
  assert.fail(`Not reached: ${what}`)
}

test('the extension is the Home Assistant connection unless this server turns it, or all extension code, off', () => {
  assert.equal(homeAssistantExtensionOn({}), true)
  assert.equal(homeAssistantExtensionOn({ HAKU_HOME_ASSISTANT_EXTENSION: 'off' }), false)
  assert.equal(homeAssistantExtensionOn({ HAKU_V1_EXTENSION_RUNTIME: 'off' }), false)
})

test('Home Assistant connections move to the extension and back in place', { skip: !database || !address, timeout: 90000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_ha_switch_' + suffix
  const role = name
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, server
  t.after(async () => {
    await server?.stop()
    await pool?.end()
    try { await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  Object.assign(url, { username: role, password: rolePassword })
  pool = new pg.Pool({ connectionString: url.href })

  const secret = randomBytes(32), cursorKey = randomBytes(32), setupCode = opaqueToken()
  let cookie
  /** Haku as it starts, moving its connections first when told to. */
  async function start(to) {
    await server?.stop()
    if (to === 'extension') await syncBundledExtension(pool, (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.home-assistant'))
    const problems = []
    if (to) await switchHomeAssistant(pool, secret, to, id => problems.push(id))
    const lifecycle = createIntegrationLifecycle(pool, secret, { runtimeTesting: { relistMs: 50 } })
    const app = createV1App(() => true, false, { pool, origin, cursorKey, integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 } })
    await lifecycle.start()
    server = { lifecycle, app, stop: async () => { server = undefined; await lifecycle.close(); await app.close() } }
    return problems
  }
  const inject = (method, path, payload) => server.app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...cookie ? { cookie } : {} } })
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload)
    assert.equal(response.statusCode, status, `${method} ${path} ${response.body}`)
    return response.body ? response.json() : undefined
  }
  const ready = id => waitFor(async () => (await owner('GET', `/integrations/${id}`)).status === 'ready', `${id} is ready`)
  async function signIn(path, payload, fixture) {
    const asked = new URL((await owner('POST', path, payload)).authorizeUrl).searchParams
    const code = fixture.issueCode(asked.get('client_id'), asked.get('code_challenge'))
    const back = await server.app.inject({ url: '/api/v1/integrations/sign-in/callback?' + new URLSearchParams({ state: asked.get('state'), code }), headers: { cookie } })
    return /integrations\/([0-9a-f-]{36})\?signIn=signed-in$/.exec(back.headers.location)?.[1] ?? assert.fail(back.headers.location)
  }
  const resources = async () => (await pool.query('SELECT id, integration_id, external_key, enablement_id IS NOT NULL AS enabled, enablement_id FROM haku_v1.resources WHERE retired_at IS NULL ORDER BY id')).rows
  const rows = async () => (await pool.query(`SELECT id, kind, endpoint, name, enabled, status, write_policy_id AS policy, secret_envelope, settings_envelope, runtime_oauth,
    configuration_version AS version FROM haku_v1.integrations ORDER BY id`)).rows

  // Two houses: one with a token, settings of its own and controls off, one signed in. And one that needs signing in again.
  const [first, second, third] = [await fakeHomeAssistant(t, address), await fakeHomeAssistant(t, address), await fakeHomeAssistant(t, address)]
  await start()
  cookie = (await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-ha-switch-password' })).headers['set-cookie'].split(';')[0]
  await owner('POST', '/setup/finish', undefined, 204)
  const typed = { kind: 'home-assistant', credential: first.credential }
  const { id: byToken } = await owner('POST', '/integrations', { ...typed, name: 'Flat', endpoint: first.origin, allowDeviceControl: false }, 201)
  await owner('PUT', `/integrations/${byToken}/settings`, { settings: { calendarDays: '14' } })
  const signedIn = await signIn('/integrations/sign-in', { provider: 'home-assistant', endpoint: second.origin }, second)
  const { id: restored } = await owner('POST', '/integrations', { ...typed, name: 'Cabin', endpoint: third.origin }, 201)
  for (const id of [byToken, signedIn, restored]) await ready(id)
  await server.lifecycle.close()
  await pool.query(`UPDATE haku_v1.integrations SET enabled = false, status = 'disabled', secret_envelope = NULL, connection_generation = NULL, catalog_sequence = 0 WHERE id = $1`, [restored])
  const before = { resources: await resources(), rows: await rows() }
  assert.ok(before.resources.length >= 3)

  // To the extension.
  assert.deepEqual(await start('extension'), [])
  const kept = ({ id, name, enabled, policy }) => ({ id, name, enabled, policy })
  const moved = await rows()
  assert.deepEqual(moved.map(kept), before.rows.map(kept))
  assert.ok(moved.every(row => row.kind === 'extension' && row.endpoint === 'haku-runtime://haku.home-assistant'))
  assert.ok(moved.every(row => ![row.secret_envelope, row.settings_envelope, row.runtime_oauth].join().includes(first.credential)))
  for (const id of [byToken, signedIn]) await ready(id)
  assert.deepEqual(await resources(), before.resources, 'the same resources, still turned on')
  assert.deepEqual((await owner('GET', '/integration-providers')).items.map(item => [item.title, item.connections]), [['Home Assistant', 3]])
  const connection = async id => { const { endpoint, signedIn, settings } = await owner('GET', `/integrations/${id}/connection`); return { endpoint, signedIn, calendarDays: settings.calendarDays.value } }
  assert.deepEqual(await connection(byToken), { endpoint: first.origin, signedIn: false, calendarDays: '14' })
  assert.deepEqual(await connection(signedIn), { endpoint: second.origin, signedIn: true, calendarDays: null })
  assert.equal(second.oauth.revoked.length, 0, 'it is the same sign-in')
  // The one without a sign-in stays off, and nothing it had is lost.
  assert.equal((await owner('GET', `/integrations/${restored}`)).status, 'disabled')

  // Starting again changes nothing.
  const settled = await rows()
  assert.deepEqual(await start('extension'), [])
  assert.deepEqual((await rows()).map(row => row.version), settled.map(row => row.version))

  // And back, with what changed meanwhile.
  await owner('PUT', `/integrations/${byToken}/settings`, { settings: { calendarDays: '7' } })
  assert.deepEqual(await start('built-in'), [])
  const back = await rows()
  assert.deepEqual(back.map(kept), before.rows.map(kept))
  assert.deepEqual(back.map(row => [row.kind, row.endpoint, row.runtime_oauth]), before.rows.map(row => ['home-assistant', row.endpoint, null]))
  for (const id of [byToken, signedIn]) await ready(id)
  assert.deepEqual(await resources(), before.resources)
  assert.equal((await connection(signedIn)).signedIn, true)
  assert.equal(second.oauth.revoked.length, 0)
  assert.deepEqual((await owner('GET', '/integration-providers')).items.map(item => item.id), ['home-assistant'])
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.integration_grants')).rows[0].n, 0)
  // The one that was off takes a new token at once.
  await owner('PUT', `/integrations/${restored}/credential`, { credential: third.credential })

  // A connection whose secrets don't open, as with another key, is reported and left alone.
  await server.lifecycle.close()
  await syncBundledExtension(pool, (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.home-assistant'))
  const unread = []
  await switchHomeAssistant(pool, randomBytes(32), 'extension', id => unread.push(id))
  assert.deepEqual(unread.sort(), [byToken, signedIn, restored].sort())
  assert.ok((await rows()).every(row => row.kind === 'home-assistant'))
})

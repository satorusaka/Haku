// Sign in with Home Assistant: Home Assistant's own OAuth 2 sign-in in place of a long-lived token. Haku's origin is
// the client ID, the redirect comes back to the same origin, and Haku keeps the refresh token sealed, renewing
// 30-minute access tokens at the connection's own address. A fixture plays Home Assistant on a private address.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { v1IntegrationConnectionSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import {
  HomeAssistantSignInRejected, homeAssistantAuthorizeUrl, homeAssistantOAuthCredential, readHomeAssistantCredential,
} from '../src/v1/modules/integrations/providers/home-assistant/oauth.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'
import { readBundledExtensions, syncBundledExtension } from '../src/v1/modules/extensions/bundled.ts'

const origin = 'https://haku.test'
const clientId = 'https://haku.test/'
const redirectUri = 'https://haku.test/api/v1/integrations/sign-in/callback'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(poll) {
  for (let tick = 0; tick < 400; tick++) {
    const result = await poll()
    if (result) return result
    await sleep(25)
  }
  assert.fail('The expected state was not reached.')
}

test('a sign-in credential is told apart from a long-lived token and keeps its client ID', () => {
  assert.deepEqual(readHomeAssistantCredential('eyJhbGciOiJIUzI1NiJ9.e30.sig'), { type: 'token', token: 'eyJhbGciOiJIUzI1NiJ9.e30.sig' })
  assert.deepEqual(readHomeAssistantCredential(homeAssistantOAuthCredential(clientId, 'refresh-one')), { type: 'oauth', clientId, refreshToken: 'refresh-one' })
  assert.throws(() => readHomeAssistantCredential('haku-ha-oauth.v1:{"broken"'), HomeAssistantSignInRejected)
})

test('the login page is on the address the Owner typed, under its path', () => {
  assert.equal(homeAssistantAuthorizeUrl('http://192.168.1.20:8123', { client_id: clientId }), 'http://192.168.1.20:8123/auth/authorize?client_id=https%3A%2F%2Fhaku.test%2F')
  assert.equal(new URL(homeAssistantAuthorizeUrl('https://example.org/ha/', {})).pathname, '/ha/auth/authorize')
  assert.throws(() => homeAssistantAuthorizeUrl('ftp://example.org', {}))
})

test('a signed-in session renews an access token first, and a revoked sign-in is invalid credentials', { skip: !address }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const code = fixture.issueCode(clientId)
  const exchange = await fetch(fixture.origin + '/auth/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: clientId }),
  }).then(response => response.json())
  const credential = homeAssistantOAuthCredential(clientId, exchange.refresh_token)

  let ready
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential, generation: randomUUID() }, async update => {
    if (update.type === 'ready') ready = update
  })
  t.after(() => session.close())
  await waitFor(() => ready)
  assert.equal(ready.providerInstanceId.replaceAll('-', ''), fixture.accountId)
  assert.equal(fixture.oauth.refreshes, 1, 'the refresh token became an access token before the WebSocket')
  assert.ok(fixture.oauth.requests.every(request => request.form.client_id === clientId))

  fixture.oauth.refreshTokens.clear()
  await assert.rejects(connectHomeAssistant({ endpoint: fixture.origin, credential, generation: randomUUID() }, async () => {}), HomeAssistantSignInRejected)
})

for (const extension of [false, true]) test(`an Owner signs in with Home Assistant to add a connection, signs in again, and Haku keeps the sign-in sealed (${extension ? 'extension' : 'built-in'})`, { skip: !database || !address, timeout: 60000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  fixture.locationName = 'Home'
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_ha_sign_in_' + suffix
  const role = 'haku_ha_sign_in_' + suffix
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
  if (extension) await syncBundledExtension(pool, (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.home-assistant'))
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), { runtimeTesting: { relistMs: 50 } })
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 },
  })
  await lifecycle.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-ha-sign-in-password' })
  assert.equal(login.statusCode, 201, login.body)
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload, ownerCookie)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const callback = query => app.inject({ method: 'GET', url: '/api/v1/integrations/sign-in/callback?' + new URLSearchParams(query), headers: { cookie: ownerCookie } })
  /** Plays the Owner's browser on Home Assistant's login page: the user signs in and Home Assistant sends them back with a code. */
  const authorize = authorizeUrl => {
    const asked = Object.fromEntries(new URL(authorizeUrl).searchParams)
    return { asked, code: fixture.issueCode(asked.client_id, asked.code_challenge) }
  }

  // Studio names the provider as the list of what can be connected does.
  const [{ id: provider, signsInAtAddress, token, endpoint: fixed }, ...others] = (await owner('GET', '/integration-providers')).items
  assert.ok(signsInAtAddress && token.label === 'Long-lived access token' && fixed === null && !others.length)
  assert.equal(provider === 'home-assistant', !extension)

  // A blocked address is refused before the Owner leaves Studio.
  const refused = await owner('POST', '/integrations/sign-in', { provider, endpoint: 'http://93.184.216.34:8123' }, 422)
  assert.equal(refused.testResult, 'restrictedEndpoint')

  // So is a typed address or token that doesn't work, saying which it is.
  const typed = { kind: extension ? 'extension' : 'home-assistant', ...extension ? { extensionId: provider } : {}, endpoint: fixture.origin, credential: fixture.credential }
  const failed = async change => (await owner('POST', '/integrations', { ...typed, ...change }, 422)).testResult
  assert.equal(await failed({ credential: 'not-the-token' }), 'invalidCredentials')
  assert.equal(await failed({ endpoint: `http://${address}:9` }), 'unreachable')
  if (extension) assert.match((await owner('POST', '/integrations', { ...typed, endpoint: 'http://93.184.216.34:8123' }, 422)).testMessage, /needs https/)
  await owner('POST', '/integrations', { ...typed, credential: undefined }, 400)
  const probe = async endpoint => (await owner('POST', '/integrations/address-test', { kind: typed.kind, ...extension ? { extensionId: provider } : {}, endpoint })).result
  assert.deepEqual([await probe(fixture.origin), await probe(`http://${address}:9`)], ['reachable', 'unreachable'])

  // During first-time setup the Owner goes back to it, whatever came of the sign-in (HAK-531).
  const early = authorize((await owner('POST', '/integrations/sign-in', { provider, endpoint: fixture.origin })).authorizeUrl)
  assert.equal((await callback({ state: early.asked.state, error: 'access_denied' })).headers.location,
    '/studio/setup?signIn=OAUTH_DENIED&providerError=access_denied')
  await owner('POST', '/setup/finish', undefined, 204)

  // Studio asks for Home Assistant's login page: Haku's origin as client ID, the callback on the same origin, PKCE.
  const { authorizeUrl } = await owner('POST', '/integrations/sign-in', { provider, endpoint: fixture.origin })
  const page = new URL(authorizeUrl)
  assert.equal(page.origin + page.pathname, fixture.origin + '/auth/authorize')
  const { asked, code } = authorize(authorizeUrl)
  assert.deepEqual({ ...asked, state: undefined, code_challenge: undefined }, {
    response_type: 'code', client_id: clientId, redirect_uri: redirectUri, code_challenge_method: 'S256', state: undefined, code_challenge: undefined,
  })

  // The callback needs the Owner's session.
  const anonymous = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${asked.state}&code=${code}` })
  assert.equal(anonymous.headers.location, '/studio/?signIn=signed-out')

  const back = await callback({ state: asked.state, code })
  assert.equal(back.statusCode, 303, back.body)
  const [, id] = /^\/studio\/integrations\/([0-9a-f-]{36})\?signIn=signed-in$/.exec(back.headers.location) ?? []
  assert.ok(id, back.headers.location)
  const exchange = fixture.oauth.requests.find(request => request.form.grant_type === 'authorization_code')
  assert.equal(exchange.form.client_id, clientId)
  assert.equal(createHash('sha256').update(exchange.form.code_verifier).digest('base64url'), asked.code_challenge)

  // Named after the location, device control on, connected with renewed access tokens.
  const created = await owner('GET', `/integrations/${id}`)
  assert.equal(created.name, extension ? 'Home Assistant' : 'Home Assistant · Home')
  assert.equal(created.allowDeviceControl, true)
  await waitFor(async () => (await owner('GET', `/integrations/${id}`)).status === 'ready')
  const connection = await owner('GET', `/integrations/${id}/connection`)
  assert.deepEqual([connection.signedIn, connection.endpoint], [true, fixture.origin])
  assert.ok(!Object.keys(connection.settings).some(key => ['url', 'token'].includes(key)))
  if (!extension) assert.deepEqual((await owner('GET', `/integrations/${id}/sign-in`)).signIn, {
    strategy: 'home-assistant', provider: 'Home Assistant', host: new URL(fixture.origin).hostname, scopes: [], redirectUri: null,
    signedIn: true, problem: null, revocable: false, device: null,
  })
  // Home Assistant has no signed-out state: removing the connection ends the sign-in.
  assert.equal((await owner('GET', `/integrations/${id}/sign-in`)).signIn.revocable, false)
  assert.equal((await owner('DELETE', `/integrations/${id}/sign-in`, undefined, 409)).code, 'SIGN_IN_NOT_REVOCABLE')
  const [refreshToken] = fixture.oauth.refreshTokens.keys()
  const { rows: [row] } = await pool.query('SELECT secret_envelope || coalesce(runtime_oauth, settings_envelope, \'\') AS secret_envelope FROM haku_v1.integrations WHERE id = $1', [id])
  assert.ok(!row.secret_envelope.includes(refreshToken), 'the refresh token is sealed at rest')
  assert.ok(!JSON.stringify(connection).includes(refreshToken) && !JSON.stringify(created).includes(refreshToken))
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM haku_v1.audit_history WHERE action = 'integration.oauth-sign-in'")).rows[0].n, 1)

  // A state works once; a refusal on Home Assistant's page comes back with its code.
  // A used state no longer says which provider it was for, so it returns to the Integrations list.
  assert.equal((await callback({ state: asked.state, code })).headers.location, '/studio/integrations?signIn=OAUTH_STATE_INVALID')
  const denied = authorize((await owner('POST', '/integrations/sign-in', { provider, endpoint: fixture.origin })).authorizeUrl)
  assert.equal((await callback({ state: denied.asked.state, error: 'access_denied' })).headers.location,
    '/studio/integrations/new?signIn=OAUTH_DENIED&providerError=access_denied')

  // A typed token can't pass for a sign-in.
  if (!extension) await owner('PUT', `/integrations/${id}/credential`, { credential: homeAssistantOAuthCredential(clientId, refreshToken) }, 400)

  // Signing in again replaces the sign-in and ends the old one in Home Assistant.
  const again = authorize((await owner('POST', `/integrations/${id}/sign-in`, { endpoint: fixture.origin })).authorizeUrl)
  assert.equal((await callback({ state: again.asked.state, code: again.code })).headers.location, `/studio/integrations/${id}?signIn=signed-in`)
  await waitFor(() => fixture.oauth.revoked.includes(refreshToken))
  assert.equal(fixture.oauth.refreshTokens.size, 1)

  // Switching back to a long-lived token is the fallback, and ends the sign-in too.
  const [second] = fixture.oauth.refreshTokens.keys()
  await owner('PUT', `/integrations/${id}/credential`, { credential: fixture.credential })
  assert.equal((await owner('GET', `/integrations/${id}/connection`)).signedIn, false)
  // The saved token never goes to another address.
  const moved = { name: 'Home', kind: extension ? 'extension' : 'home-assistant', endpoint: 'http://192.168.77.77:8123' }
  assert.equal((await owner('PUT', `/integrations/${id}`, moved, 409)).code, 'INTEGRATION_CREDENTIAL_REQUIRED')
  if (extension) await owner('PUT', `/integrations/${id}/settings`, { settings: { url: 'http://192.168.77.77:8123' } }, 400)
  assert.equal((await owner('PUT', `/integrations/${id}`, { ...moved, endpoint: fixture.origin })).name, 'Home')
  await waitFor(() => fixture.oauth.revoked.includes(second))

  // A sign-in revoked in the Home Assistant profile shows as invalid credentials.
  const third = authorize((await owner('POST', `/integrations/${id}/sign-in`, { endpoint: fixture.origin })).authorizeUrl)
  await callback({ state: third.asked.state, code: third.code })
  fixture.oauth.refreshTokens.clear()
  // Its access tokens end with it. The extension uses the one it has until then.
  if (extension) fixture.accepts = () => false
  // The callback reconnects with the new sign-in, and that connection may only open after a single disconnect, with an
  // access token renewed just before the clear. Keep dropping sockets until a reconnect has to renew and is refused.
  await waitFor(async () => {
    fixture.disconnect()
    return (await owner('GET', `/integrations/${id}`)).status === 'invalidCredentials'
  })
  fixture.accepts = token => token === fixture.credential

  // After a backup is restored the credential is gone (restore.ts), and the extension's address with it. Entering both
  // under Edit connection, or signing in again, brings the same connection back.
  const restore = () => pool.query(`UPDATE haku_v1.integrations SET enabled = false, status = 'disabled', connection_generation = NULL, catalog_sequence = 0,
    secret_envelope = NULL, settings_envelope = NULL, runtime_oauth = NULL, configuration_version = configuration_version + 1`)
  await restore()
  const restored = v1IntegrationConnectionSchema.parse(await owner('GET', `/integrations/${id}/connection`))
  assert.deepEqual([restored.endpoint, restored.signedIn], [extension ? '' : fixture.origin, false])
  assert.equal((await owner('PUT', `/integrations/${id}/enabled`, { enabled: true }, 409)).code, 'INTEGRATION_CREDENTIAL_REQUIRED')
  assert.equal((await owner('PUT', `/integrations/${id}`, { ...moved, endpoint: fixture.origin, credential: fixture.credential })).status, 'disabled')
  await owner('PUT', `/integrations/${id}/enabled`, { enabled: true })
  await waitFor(async () => (await owner('GET', `/integrations/${id}`)).status === 'ready')
  await restore()
  const after = authorize((await owner('POST', `/integrations/${id}/sign-in`, { endpoint: fixture.origin })).authorizeUrl)
  assert.equal((await callback({ state: after.asked.state, code: after.code })).headers.location, `/studio/integrations/${id}?signIn=signed-in`)
  assert.equal((await owner('GET', `/integrations/${id}/connection`)).signedIn, true)
})

// Home network mode (ADR-043): with no HAKU_ORIGIN, plain HTTP on private addresses only.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocket } from 'ws'
import { serverOptions } from '../src/config.ts'
import { createOpenedAddresses, homeOrigin, isPrivateAddress } from '../src/v1/address.ts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, V1StartupError } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { displayCookieOf, pairDisplay } from '../test-support/pairing.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const secret = randomBytes(32).toString('base64')

test('HAKU_ORIGIN decides the mode, and a wrong one says what to do', () => {
  for (const HAKU_ORIGIN of [undefined, '', '  ']) assert.equal(serverOptions({ HAKU_SECRET: secret, HAKU_ORIGIN }).origin, null)
  assert.equal(serverOptions({ HAKU_SECRET: secret, HAKU_ORIGIN: 'https://haku.example.com/' }).origin, 'https://haku.example.com')
  const refused = (env, message) => assert.throws(() => serverOptions({ HAKU_SECRET: secret, ...env }), error => error instanceof V1StartupError && message.test(error.message))
  refused({ HAKU_ORIGIN: 'http://192.168.1.20:3000' }, /leave it empty/)
  refused({ HAKU_ORIGIN: 'haku.example.com' }, /must be an HTTPS address/)
  refused({ HAKU_ORIGIN: 'https://haku.example.com/haku' }, /nothing after it/)
  const oidc = { HAKU_OIDC_ISSUER: 'https://id.example.com', HAKU_OIDC_CLIENT_ID: 'haku', HAKU_OIDC_CLIENT_SECRET: 'x' }
  refused(oidc, /Single sign-on needs HTTPS/)
  assert.ok(serverOptions({ HAKU_SECRET: secret, HAKU_ORIGIN: 'https://haku.example.com', ...oidc }).oidc)
  const only = HAKU_OIDC_ONLY => serverOptions({ HAKU_SECRET: secret, HAKU_ORIGIN: 'https://haku.example.com', ...oidc, HAKU_OIDC_ONLY }).oidcOnly
  assert.deepEqual([undefined, '', 'false', 'true', ' TRUE '].map(only), [false, false, false, true, true])
  refused({ HAKU_ORIGIN: 'https://haku.example.com', ...oidc, HAKU_OIDC_ONLY: 'yes' }, /must be true or false/)
  refused({ HAKU_OIDC_ONLY: 'true' }, /needs the three other/)
  // The setup link opens where Docker publishes Haku.
  for (const [HAKU_BIND_ADDRESS, HAKU_HOST_PORT, openAt] of [
    [undefined, undefined, 'localhost:3000'], ['', '', 'localhost:3000'], ['0.0.0.0', '8090', 'localhost:8090'],
    ['192.168.1.20', '3000', '192.168.1.20:3000'], ['[fd00::5]', '3000', '[fd00::5]:3000'],
  ]) assert.equal(serverOptions({ HAKU_SECRET: secret, HAKU_BIND_ADDRESS, HAKU_HOST_PORT }).openAt, openAt)
})

test('only home network addresses count', () => {
  for (const [host, origin] of [
    ['192.168.1.20:3000', 'http://192.168.1.20:3000'], ['10.0.0.4', 'http://10.0.0.4'], ['172.31.0.2:80', 'http://172.31.0.2'],
    ['100.101.102.103:3000', 'http://100.101.102.103:3000'], ['127.0.0.1:3000', 'http://127.0.0.1:3000'], ['localhost:3000', 'http://localhost:3000'],
    ['nas:3000', 'http://nas:3000'], ['NAS.local:3000', 'http://nas.local:3000'], ['haku.lan', 'http://haku.lan'], ['haku.home.arpa', 'http://haku.home.arpa'],
    ['haku.internal:8080', 'http://haku.internal:8080'], ['[fd12::20]:3000', 'http://[fd12::20]:3000'], ['[::1]:3000', 'http://[::1]:3000'],
  ]) assert.equal(homeOrigin(host), origin, host)
  for (const host of [
    undefined, '', '203.0.113.9:3000', '8.8.8.8', '172.32.0.1', '[2001:db8::1]:3000', 'haku.example.com', 'evil.com:3000', 'nas.local.evil.com',
    'nas@evil.com', 'nas/..', 'nas nas', '192.168.1.20.nip.io', '.', 'nas:99999', 'xn--local-.com',
  ]) assert.equal(homeOrigin(host), null, String(host))
  for (const address of ['192.168.1.9', '::ffff:192.168.1.9', '127.0.0.1', '::1', 'fe80::1%eth0', 'fd00::2']) assert.equal(isPrivateAddress(address), true, address)
  for (const address of ['203.0.113.9', '::ffff:203.0.113.9', '2001:db8::1', '']) assert.equal(isPrivateAddress(address), false, address)
})

test('the addresses Haku was opened at are kept for the extension sandbox, newest last', () => {
  const opened = createOpenedAddresses('8080', 4)
  opened.add('http://192.168.1.20:3000')
  assert.deepEqual(['192.168.1.20:3000', '192.168.1.20:8080', '192.168.1.20:80', '192.168.1.21:3000'].map(opened.has), [true, true, false, false])
  opened.add('http://[fd12::20]:3000')
  assert.equal(opened.has('fd12::20:3000'), true)
  opened.add('http://nas')
  assert.deepEqual([opened.has('nas:80'), opened.has('192.168.1.20:3000')], [true, false])
})

test('without an address, Haku serves the home network over plain HTTP and nobody else', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_home_${suffix}`
  const role = `haku_home_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool
  const apps = []
  t.after(async () => {
    try {
      for (const app of apps) await app.close()
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  const code = opaqueToken()
  const openedAddresses = createOpenedAddresses('8080')
  const app = createV1App(() => true, false, { pool, origin: null, openedAddresses, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  const https = createV1App(() => true, false, { pool, origin: 'https://haku.test', cursorKey: randomBytes(32) })
  apps.push(app, https)

  const at = 'http://192.168.1.20:3000'
  const call = (method, path, { host = '192.168.1.20:3000', origin = at, cookie, payload, headers, remoteAddress = '192.168.1.55' } = {}) => app.inject({
    method, url: path, payload, remoteAddress, headers: { host, ...(origin ? { origin } : {}), 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...headers },
  })
  const account = { code, username: 'Owner', password: 'a-long-enough-password' }

  // Another website, whatever name it gives itself, can't save anything.
  for (const origin of ['http://evil.example', 'https://192.168.1.20:3000', 'http://192.168.1.20:8080', 'null', undefined]) {
    assert.equal((await call('POST', '/api/v1/auth/bootstrap', { origin: origin ?? null, payload: account })).json().code, 'ORIGIN_DENIED', String(origin))
  }
  // A hostile name pointing at Haku, a public address, a public caller, and an HTTPS proxy with no address set.
  for (const options of [
    { host: 'evil.example:3000', origin: 'http://evil.example:3000' }, { host: '203.0.113.9:3000', origin: 'http://203.0.113.9:3000' },
    { remoteAddress: '203.0.113.50' }, { headers: { 'x-forwarded-proto': 'https' } },
  ]) {
    const api = await call('POST', '/api/v1/auth/bootstrap', { ...options, payload: account })
    assert.deepEqual([api.statusCode, api.json().code], [403, 'HOME_NETWORK_ONLY'], JSON.stringify(options))
    const page = await call('GET', '/studio/', options)
    assert.equal(page.statusCode, 403)
    assert.match(page.headers['content-type'], /text\/html/)
    assert.match(page.body, /HAKU_ORIGIN/)
    assert.doesNotMatch(page.body, /evil/)
  }
  assert.equal(openedAddresses.has('evil.example:3000'), false)

  const created = await call('POST', '/api/v1/auth/bootstrap', { payload: account })
  assert.equal(created.statusCode, 201, created.body)
  const setCookie = created.headers['set-cookie']
  assert.match(setCookie, /^haku_session_http=/)
  assert.match(setCookie, /HttpOnly/)
  assert.match(setCookie, /SameSite=Lax/)
  assert.doesNotMatch(setCookie, /Secure/)
  const cookie = setCookie.split(';')[0]
  assert.equal(openedAddresses.has('192.168.1.20:3000'), true)
  const state = (await call('GET', '/api/v1/auth/state', { cookie })).json()
  assert.deepEqual([state.encrypted, state.account.username], [false, 'Owner'])
  // Each request is checked against its own address, so a new one from the router needs no change.
  assert.equal((await call('POST', '/api/v1/spaces', { cookie, payload: { name: 'Upstairs' }, host: 'nas.local:3000', origin: 'http://nas.local:3000' })).statusCode, 201)
  assert.equal((await call('GET', '/api/v1/about', { cookie })).json().server.address, '192.168.1.20:3000')

  // An HTTPS server reads neither cookie, and its own aren't read here.
  const overHttps = value => https.inject({ url: '/api/v1/auth/state', headers: { cookie: value } }).then(response => response.json())
  assert.deepEqual([(await overHttps(cookie)).account, (await overHttps(cookie)).encrypted], [null, true])
  const signedIn = await https.inject({ method: 'POST', url: '/api/v1/auth/session', headers: { origin: 'https://haku.test' }, payload: { username: 'Owner', password: account.password } })
  assert.match(signedIn.headers['set-cookie'], /^haku_session=.*Secure/)
  assert.equal((await call('GET', '/api/v1/auth/state', { cookie: signedIn.headers['set-cookie'].split(';')[0] })).json().account, null)

  // A screen pairs, and both live connections check the address each was opened at.
  const spaceId = (await call('GET', '/api/v1/spaces', { cookie })).json().items[0].id
  const display = await call('POST', `/api/v1/spaces/${spaceId}/displays`, { cookie, payload: { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' } })
  const claimed = await pairDisplay({ inject: options => app.inject({ ...options, headers: { host: '192.168.1.20:3000', ...options.headers } }) },
    { origin: at, ownerCookie: cookie, displayId: display.json().id })
  assert.match(claimed.headers['set-cookie'], /^haku_display_http=(?!.*Secure)/)
  await app.listen({ host: '127.0.0.1', port: 0 })
  const { port } = app.server.address()
  async function connect(path, protocol, session, origin, host = `127.0.0.1:${port}`) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, [protocol], { headers: { origin, host, cookie: session, 'x-haku-widget-format': '1' } })
    socket.on('error', () => {})
    const status = await new Promise(resolve => {
      socket.once('open', () => resolve(101))
      socket.once('unexpected-response', (upgrade, response) => { upgrade.destroy(); resolve(response.statusCode) })
    })
    socket.terminate()
    return status
  }
  for (const stream of [['/api/v1/studio/stream', 'haku.studio.v1', cookie], ['/api/v1/runtime/stream', 'haku.display.v1', displayCookieOf(claimed)]]) {
    assert.equal(await connect(...stream, `http://127.0.0.1:${port}`), 101, stream[0])
    assert.equal(await connect(...stream, 'http://evil.example'), 403, stream[0])
    assert.equal(await connect(...stream, 'http://evil.example', 'evil.example'), 403, stream[0])
  }
  // Signing out clears this mode's cookie.
  assert.match((await call('DELETE', '/api/v1/auth/session', { cookie })).headers['set-cookie'], /^haku_session_http=;/)
})

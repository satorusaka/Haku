// Signing in at an address the Owner types (HAK-565), as Home Assistant needs: the sign-in's pages are paths on that
// address, Haku's own address is the client ID, and the access token travels in WebSocket messages.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { after, beforeEach, before, test } from 'node:test'
import { WebSocketServer } from 'ws'
import { createBroker } from '@haku/extension-host/broker'
import { createConnections } from '@haku/extension-host/connections'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { runtimeWidening, v1ExtensionRuntimeSchema } from '@haku/contracts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const nonce = 'n'.repeat(24)
const token = `⁣haku-secret:${nonce}:oauth⁣`
const capability = 'example.home.light.v1'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(check, what) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const value = await check()
    if (value) return value
    await wait(20)
  }
  assert.fail(`Timed out waiting for ${what}`)
}

/** A home server like Home Assistant: a token endpoint, and a WebSocket that signs in with a message. */
const home = { forms: [], auths: [], headers: [], valid: new Set(), revoked: new Set(), issued: 0, down: false }
const server = createServer((req, res) => {
  let body = ''
  req.on('data', chunk => { body += chunk })
  req.on('end', () => {
    const form = Object.fromEntries(new URLSearchParams(body))
    home.forms.push({ url: req.url, form, headers: req.headers })
    const json = (status, value) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (home.down) return json(503, {})
    if (req.url === '/ha/auth/revoke') {
      home.revoked.add(form.token)
      return json(200, {})
    }
    if (req.url !== '/ha/auth/token') return json(404, {})
    if (form.grant_type === 'refresh_token' && home.revoked.has(form.refresh_token)) return json(400, { error: 'invalid_grant' })
    const access = `access-${++home.issued}`
    home.valid.add(access)
    json(200, { access_token: access, expires_in: 1800, ...form.grant_type === 'authorization_code' ? { refresh_token: 'refresh-one' } : {} })
  })
})
const sockets = new WebSocketServer({ server })
sockets.on('connection', (socket, request) => {
  home.headers.push(request.headers)
  socket.on('message', raw => {
    const message = JSON.parse(raw)
    if (message.type !== 'auth') return
    home.auths.push(message.access_token)
    socket.send(JSON.stringify({ type: home.valid.has(message.access_token) ? 'auth_ok' : 'auth_invalid' }))
  })
})
let port
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
})
beforeEach(() => Object.assign(home, { forms: [], auths: [], headers: [], valid: new Set(), revoked: new Set(), issued: 0, down: false }))
after(() => {
  for (const socket of sockets.clients) socket.terminate()
  server.close()
})

const oauth = {
  provider: 'Home', address: 'url', authorizeUrl: '/auth/authorize', tokenUrl: '/auth/token', revokeUrl: '/auth/revoke', clientId: 'haku:address',
  sendTo: ['local:url'], purpose: 'Your home',
}
const declare = (over = {}, more = {}) => ({
  local: [{ setting: 'url', protocols: ['http', 'https', 'ws', 'wss'], purpose: 'Your home server' }],
  settings: [{ key: 'url' }], oauth: { ...oauth, ...over }, ...more,
})
const testing = { resolve: async () => ['192.168.1.20'], route: () => ({ address: '127.0.0.1', port }) }
const options = (over = {}) => ({
  runtime: runtimeDeclarationSchema.parse(declare()), values: { url: `http://home.lan:${port}/ha/` }, nonce, limits: defaultRunnerLimits, ...testing, ...over,
})
const signedIn = (over = {}) => ({ refreshToken: 'refresh-one', clientId: 'https://haku.test/', signedInAt: new Date().toISOString(), ...over })
function held(state, over = {}) {
  const saved = []
  const broker = createBroker(options({ oauth: { state, save: async value => { saved.push(value) } }, ...over }))
  const events = []
  const connections = createConnections(broker, defaultRunnerLimits, event => events.push(event))
  const run = async request => JSON.parse(await connections.handle(JSON.stringify(request)))
  return { broker, connections, events, saved, run }
}

test('a sign-in names an address setting and paths on it, or https addresses, never a mix', () => {
  const problems = value => runtimeDeclarationSchema.safeParse(value).error?.issues.map(issue => issue.message).join(' ') ?? ''
  assert.equal(problems(declare()), '')
  assert.match(problems(declare({ tokenUrl: 'https://token.example.com/' })), /path/)
  assert.match(problems(declare({ address: undefined })), /https/)
  assert.match(problems(declare({ authorizeUrl: '//evil.example.com/authorize' })), /path/)
  assert.match(problems(declare({ address: 'other' })), /other/)
  assert.match(problems(declare({}, { local: [{ setting: 'url', protocols: ['mqtt'], topics: ['a'], purpose: 'Broker' }] })), /http/)
  assert.match(problems(declare({ sendTo: ['local:other'] })), /local:other/)
  assert.match(problems(declare({ clientSecret: 'secret' }, { settings: [{ key: 'url' }, { key: 'secret', secret: true }] })), /client secret/)
})

test('Haku signs in at the address the Owner typed, with its own address as the client ID', async () => {
  const broker = createBroker(options({ hakuAddress: 'https://haku.test/' }))
  const page = new URL(await broker.authorizeUrl({ redirectUri: 'https://haku.test/back', state: 's', challenge: 'c' }))
  assert.equal(page.origin + page.pathname, `http://home.lan:${port}/ha/auth/authorize`)
  assert.equal(page.searchParams.get('client_id'), 'https://haku.test/')
  assert.equal(page.searchParams.get('redirect_uri'), 'https://haku.test/back')
  assert.equal(page.searchParams.get('code_challenge_method'), 'S256')

  const state = await broker.exchangeCode('code', 'verifier', 'https://haku.test/back')
  assert.equal(home.forms[0].url, '/ha/auth/token')
  assert.equal(home.forms[0].form.client_id, 'https://haku.test/')
  assert.equal(home.forms[0].headers.authorization, undefined)
  assert.equal(state.clientId, 'https://haku.test/', 'kept, because the provider ties the sign-in to it')

  // An address without a scheme uses the first protocol the extension declares.
  const bare = createBroker(options({ hakuAddress: 'https://haku.test/', values: { url: `home.lan:${port}` } }))
  assert.match(await bare.authorizeUrl({ redirectUri: 'r', state: 's', challenge: 'c' }), new RegExp(`^http://home\\.lan:${port}/auth/authorize\\?`))
  const none = createBroker(options({ hakuAddress: 'https://haku.test/', values: {} }))
  await assert.rejects(none.authorizeUrl({ redirectUri: 'r', state: 's', challenge: 'c' }), /address/)
  const loopback = createBroker(options({ hakuAddress: 'https://haku.test/', resolve: async () => ['127.0.0.1'] }))
  await assert.rejects(loopback.authorizeUrl({ redirectUri: 'r', state: 's', challenge: 'c' }), /reserved for Haku/)
})

test('a WebSocket message carries a current access token, renewed first when it is about to expire', async () => {
  const net = held(signedIn({ accessToken: 'stale', expiresAt: Date.now() + 1000 }))
  assert.deepEqual(await net.run({ op: 'open', name: 'home', url: `ws://home.lan:${port}/ha/api/websocket` }), {})
  assert.deepEqual(await net.run({ op: 'send', name: 'home', text: JSON.stringify({ type: 'auth', access_token: token }) }), {})
  await until(() => net.events.some(event => event.text?.includes('auth_ok')), 'the sign-in')
  assert.deepEqual(home.auths, ['access-1'])
  assert.deepEqual(home.forms.map(({ form }) => form), [{ grant_type: 'refresh_token', refresh_token: 'refresh-one', client_id: 'https://haku.test/' }])
  assert.equal(net.saved.at(-1).accessToken, 'access-1')

  await net.run({ op: 'send', name: 'home', text: JSON.stringify({ type: 'auth', access_token: token }) })
  await until(() => home.auths.length === 2, 'the second message')
  assert.equal(home.forms.length, 1, 'a token that still works is used again')
  net.connections.closeAll()

  const out = held(null)
  await out.run({ op: 'open', name: 'home', url: `ws://home.lan:${port}/ha/api/websocket` })
  assert.match((await out.run({ op: 'send', name: 'home', text: token })).error, /Not signed in to Home/)
  out.connections.closeAll()
})

test('a connection that reconnects sends a current token in its headers, not the one it opened with', async () => {
  let now = Date.now()
  const net = held(signedIn({ accessToken: 'first', expiresAt: now + 1800_000 }), { now: () => now })
  await net.run({ op: 'open', name: 'home', url: `ws://home.lan:${port}/ha/api/websocket`, headers: { authorization: `Bearer ${token}` } })
  assert.equal(home.headers[0].authorization, 'Bearer first')
  now += 3600_000
  for (const socket of sockets.clients) socket.terminate()
  await until(() => home.headers.length === 2, 'the reconnect')
  assert.equal(home.headers[1].authorization, 'Bearer access-1')
  net.connections.closeAll()
})

test('a token the service stopped taking is renewed on request; a busy service keeps the sign-in, a revoked one ends', async () => {
  const state = signedIn({ accessToken: 'refused', expiresAt: Date.now() + 1800_000 })
  const net = held(state)
  home.down = true
  await assert.rejects(net.broker.renewSignIn(), /503/)
  assert.equal(net.broker.oauth().signedIn, true)
  home.down = false
  await net.broker.renewSignIn()
  assert.equal(net.saved.at(-1).accessToken, 'access-1')

  home.revoked.add('refresh-one')
  await assert.rejects(net.broker.renewSignIn())
  assert.deepEqual(net.broker.oauth(), { signedIn: false, signedInAt: null, problem: 'Home ended the sign-in. Sign in again.' })
  assert.equal(net.saved.at(-1).ended, 'Home ended the sign-in. Sign in again.')
  assert.ok(!JSON.stringify(net.saved.at(-1)).includes('refresh-one'), 'the tokens are forgotten')

  // What was kept says so after a restart too.
  assert.deepEqual(held(net.saved.at(-1)).broker.oauth(), { signedIn: false, signedInAt: null, problem: 'Home ended the sign-in. Sign in again.' })
})

test('an idle sign-in is renewed now and then, so the service does not forget it', async () => {
  let now = Date.now()
  const net = held(signedIn({ accessToken: 'first', expiresAt: now + 1800_000 }), { now: () => now })
  await net.broker.keepSignedIn()
  assert.equal(home.forms.length, 0)
  now += 6 * 3600_000
  await net.broker.keepSignedIn()
  assert.equal(home.forms.length, 1)
  home.down = true
  now += 6 * 3600_000
  await net.broker.keepSignedIn()
  assert.equal(net.broker.oauth().signedIn, true, 'a service that is down is tried again later')
})

test('signing out tells the service, when the extension says where', async () => {
  const broker = createBroker(options())
  await broker.revokeSignIn(signedIn())
  assert.deepEqual(home.forms.map(({ url, form }) => [url, form.token]), [['/ha/auth/revoke', 'refresh-one']])
})

// A module like the Home Assistant one: it signs in with a message, and asks for a new token when that is refused.
const code = `
async function open(ctx) {
  await ctx.connections.open('home', ctx.settings.url.replace('http', 'ws') + '/api/websocket');
  await auth(ctx);
}
const auth = ctx => ctx.connections.send('home', JSON.stringify({ type: 'auth', access_token: ctx.secret('oauth') }));
globalThis.__module = {
  catalog: async ctx => {
    if (!ctx.oauth.signedIn) return [];
    await open(ctx);
    return [{ key: 'lamp', label: 'Lamp', capabilities: ['${capability}'], order: 0 }];
  },
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { on: true } })),
  message: async (ctx, events) => {
    for (const event of events) {
      if (event.type === 'open') await auth(ctx);
      else if (event.type === 'message') {
        const { type } = JSON.parse(event.data);
        ctx.log('info', type);
        if (type === 'auth_invalid') { await ctx.oauth.renew(); await auth(ctx); }
      }
    }
  },
}`
const capabilities = { [capability]: { report: { type: 'object', properties: { on: { type: 'boolean' } }, required: ['on'] }, actions: {} } }
async function session(t, state) {
  const kept = { state }
  const updates = []
  const runtime = runtimeDeclarationSchema.parse(declare())
  const running = await connectRuntimeModule({
    persistent: true, endpoint: 'haku-runtime://home', credential: '', integrationId: randomUUID(), generation: randomUUID(), capabilities,
    context: { settings: { url: `http://home.lan:${port}/ha` }, household: null },
    runtimeModule: { name: 'home', code, runtime, trustedCertificates: {} },
  }, async update => { updates.push(update) }, {
    runtimeTesting: testing,
    runtimeStore: { load: async () => new Map(), write: async () => {}, loadOAuth: async () => kept.state, saveOAuth: async (_id, value) => { kept.state = value } },
  })
  t.after(() => running.close())
  return { running, updates, kept }
}

test('a module renews a refused token, and stops for the Owner once the sign-in is revoked', async t => {
  const { running, updates, kept } = await session(t, signedIn({ accessToken: 'refused', expiresAt: Date.now() + 1800_000 }))
  await until(async () => (await running.status()).logs.some(line => line.message === 'auth_ok'), 'the renewed sign-in')
  assert.deepEqual(home.auths, ['refused', 'access-1'])
  assert.ok(updates.some(update => update.type === 'baseline.end'))

  home.revoked.add('refresh-one')
  home.valid.clear()
  for (const socket of sockets.clients) socket.terminate()
  assert.equal(await running.closed, 'invalidCredentials')
  assert.equal(running.problem(), 'Home ended the sign-in. Sign in again.')
  assert.equal(kept.state.ended, 'Home ended the sign-in. Sign in again.')

  // Starting again changes nothing until the Owner signs in: the module doesn't run, so it can't list an empty home.
  const again = await session(t, kept.state)
  assert.equal(await again.running.closed, 'invalidCredentials')
  assert.equal(again.running.problem(), 'Home ended the sign-in. Sign in again.')
  assert.deepEqual(again.updates, [])
})

test('an update that moves the sign-in to an address asks the Owner', () => {
  const runtime = over => v1ExtensionRuntimeSchema.parse({ module: { path: 'module.js', sha256: 'a'.repeat(64) }, local: declare().local, oauth: { ...oauth, ...over } })
  const none = v1ExtensionRuntimeSchema.parse({ module: { path: 'module.js', sha256: 'a'.repeat(64) }, local: declare().local })
  assert.deepEqual(runtimeWidening(none, runtime(), { url: 'Address' }), [{ kind: 'signin', text: 'Signs in to your Home account at your Address' }])
  assert.deepEqual(runtimeWidening(runtime(), runtime()), [])
  assert.equal(runtimeWidening(runtime(), runtime({ tokenUrl: '/other' })).length, 1)
})

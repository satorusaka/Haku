// OAuth 2 sign-in for runtime modules (HAK-212) through the whole server path: the Owner starts a sign-in, the
// provider sends them back to the callback, Haku trades the code for tokens, keeps them sealed, and puts a current
// access token in place of ctx.secret('oauth') on the module's requests. A fixture HTTPS server plays the provider.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-runtime-oauth-password'
const clientSecret = 'client-secret-sentinel-41c9'
let hasOpenssl = true
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }) } catch { hasOpenssl = false }

// Lists the signed-in account once there is one; signed out, it lists nothing and waits for the Owner.
const code = `globalThis.__module = {
  catalog: async ctx => {
    if (!ctx.oauth.signedIn) { ctx.log('info', 'waiting for sign-in'); return []; }
    const me = await (await ctx.fetch('https://api.example.com/me', { headers: { authorization: 'Bearer ' + ctx.secret('oauth') } })).json();
    return [{ key: 'me', label: 'Signed in as ' + me.name, capabilities: ['example.profile.me.v1'], order: 0 }];
  },
  refresh: async (ctx, keys) => [],
}`

// Plex's own code sign-in, written by the module (HAK-703). It asks whether the token is over when its server refuses it.
const plexCode = `const plex = async (ctx, path, init = {}) => {
  let id = await ctx.store.get('id');
  if (!id) await ctx.store.set('id', id = 'haku-' + crypto.randomUUID());
  return ctx.fetch('https://api.example.com/api/v2' + path, { ...init, headers: { ...init.headers, 'x-plex-client-identifier': id } });
};
globalThis.__module = {
  signIn: {
    start: async ctx => {
      const pin = await (await plex(ctx, '/pins', { method: 'POST' })).json();
      return { code: pin.code, url: 'https://plex.tv/link', completeUrl: 'https://www.plex.tv/link/?pin=' + pin.code, expiresSeconds: pin.expiresIn, state: { id: pin.id } };
    },
    poll: async (ctx, { id }) => {
      const { authToken } = await (await plex(ctx, '/pins/' + id)).json();
      return authToken ? { token: authToken } : 'waiting';
    },
    end: async ctx => { await plex(ctx, '/users/signout', { method: 'DELETE', headers: { 'x-plex-token': ctx.secret('oauth') } }) },
  },
  catalog: async ctx => {
    if (!ctx.oauth.signedIn) return [];
    const headers = { 'x-plex-token': ctx.secret('oauth') };
    const response = await ctx.fetch('https://api.example.com/library', { headers });
    if (response.status === 401 && (await plex(ctx, '/user', { headers })).status === 401) await ctx.oauth.renew();
    return [{ key: 'me', label: 'Attic ' + response.status, capabilities: ['example.profile.me.v1'], order: 0 }];
  },
  refresh: async (ctx, keys) => [],
}`

/** A published extension that declares the client settings; the module itself comes from the development registry. */
function githubFixture(repository) {
  const sha = randomBytes(20).toString('hex')
  const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
  const capability = Buffer.from(JSON.stringify({ name: 'example.profile.me.v1', report: { type: 'object', properties: { name: { type: 'string', maxLength: 64 } } }, actions: {} }))
  const manifest = Buffer.from(JSON.stringify({
    formatVersion: 1, id: 'example.profile', title: 'Profile', repository, version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    capabilities: [{ path: 'capabilities/0.json', sha256: sha256(capability) }],
    connection: { settings: [{ key: 'clientId', label: 'Client ID' }, { key: 'clientSecret', label: 'Client secret', secret: true }, { key: 'url', label: 'Address', required: false }] },
  }))
  const files = new Map([
    [`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(capability)],
    [`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(manifest)],
    [`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } }],
    [`/repos/${repository}`, { id: 304, full_name: repository, private: false, default_branch: 'main' }],
    [`/repos/${repository}/releases?per_page=30`, []],
  ])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('an Owner signs a runtime connection in with OAuth, and Haku keeps the tokens out of the module', { skip: !database || !hasOpenssl, timeout: 60000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'haku-oauth-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(directory, 'key.pem'), '-out', join(directory, 'cert.pem'), '-days', '2',
    '-subj', '/CN=api.example.com', '-addext', 'subjectAltName=DNS:api.example.com,DNS:accounts.example.com'], { stdio: 'ignore' })
  const tls = { key: readFileSync(join(directory, 'key.pem'), 'utf8'), cert: readFileSync(join(directory, 'cert.pem'), 'utf8') }
  const seen = []
  let devicePolls = 0
  let lasting = false
  const plex = { linked: false, ended: false, refused: false }
  const provider = createServer(tls, (req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, form: Object.fromEntries(new URLSearchParams(body)) })
      const form = new URLSearchParams(body)
      const json = (status, value) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
      if (req.url === '/token' && form.get('grant_type') === 'authorization_code') {
        return form.get('code') === 'good-code' ? json(200, { access_token: 'access-one', refresh_token: 'refresh-one', expires_in: 3600, scope: 'profile' }) : json(400, { error: 'invalid_grant' })
      }
      // Device sign-in: one poll before the Owner enters the code, then the tokens.
      if (req.url === '/device') return json(200, { device_code: 'device-one', user_code: 'WDJB-MJHT', verification_uri: 'https://accounts.example.com/device', expires_in: 600, interval: 5 })
      if (req.url === '/token' && form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:device_code') {
        devicePolls++
        if (form.get('device_code') !== 'device-one') return json(400, { error: 'invalid_grant' })
        return devicePolls < 2 ? json(400, { error: 'authorization_pending' }) : lasting ? json(200, { access_token: 'access-one', token_type: 'bearer' }) : json(200, { access_token: 'access-one', refresh_token: 'refresh-device', expires_in: 3600 })
      }
      // Plex's PINs, as plex.tv answers them.
      const plexToken = req.headers['x-plex-token'] === 'plex-token' && !plex.ended
      const pin = { id: 136115887, code: 'HRDN', expiresIn: 900, authToken: plex.linked ? 'plex-token' : null }
      if (req.url === '/api/v2/pins' && req.method === 'POST') return json(201, { ...pin, authToken: null })
      if (req.url === '/api/v2/pins/136115887') return json(200, pin)
      if (req.url === '/api/v2/user') return plexToken ? json(200, { id: 1 }) : json(401, { errors: [{ code: 1001 }] })
      if (req.url === '/api/v2/users/signout' && req.method === 'DELETE') return res.writeHead(204).end()
      if (req.url === '/library') return plexToken && !plex.refused ? json(200, {}) : json(401, {})
      if (req.url === '/revoke') return json(200, {})
      if (req.url === '/me') return req.headers.authorization === 'Bearer access-one' ? json(200, { name: 'Jimmy' }) : json(401, {})
      json(404, {})
    })
  })
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve))

  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_runtime_oauth_' + suffix
  const role = 'haku_runtime_oauth_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    provider.close()
    rmSync(directory, { recursive: true, force: true })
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

  const runtime = runtimeDeclarationSchema.parse({
    network: [{ host: 'api.example.com', purpose: 'Your profile' }],
    settings: [{ key: 'clientId' }, { key: 'clientSecret', secret: true }],
    oauth: {
      provider: 'Example', authorizeUrl: 'https://accounts.example.com/authorize', tokenUrl: 'https://api.example.com/token',
      scopes: ['profile', 'offline'], clientId: 'clientId', clientSecret: 'clientSecret', authorizeParams: { access_type: 'offline' },
      sendTo: ['api.example.com'], purpose: 'Reads your profile',
    },
  })
  const deviceRuntime = runtimeDeclarationSchema.parse({
    ...runtime, oauth: { ...runtime.oauth, flow: 'device', authorizeUrl: undefined, deviceUrl: 'https://api.example.com/device', authorizeParams: {} },
  })
  // A service the Owner runs: its pages are paths on the address they type, and Haku's address is the client ID (HAK-565).
  const addressRuntime = runtimeDeclarationSchema.parse({
    ...runtime, settings: [{ key: 'url' }], local: [{ setting: 'url', protocols: ['https'], purpose: 'Your server' }],
    oauth: { provider: 'Home', address: 'url', authorizeUrl: '/authorize', tokenUrl: '/token', revokeUrl: '/revoke', clientId: 'haku:address', sendTo: ['local:url'], purpose: 'Your home' },
  })
  const plexRuntime = runtimeDeclarationSchema.parse({
    ...runtime, oauth: { provider: 'Plex', flow: 'module', sendTo: ['api.example.com'], purpose: 'Your Plex' },
  })
  const options = {
    runtimeModules: new Map([
      ['profile', { name: 'profile', code, trustedCertificates: {}, runtime }],
      ['profile-address', { name: 'profile-address', code, trustedCertificates: {}, runtime: addressRuntime }],
      ['profile-plex', { name: 'profile-plex', code: plexCode, trustedCertificates: {}, runtime: plexRuntime }],
      ['profile-device', { name: 'profile-device', code, trustedCertificates: {}, runtime: deviceRuntime }],
    ]),
    runtimeTesting: {
      devicePollMs: 20,
      resolve: async host => host === 'api.example.com' ? ['93.184.216.34'] : [], ca: [tls.cert],
      route: host => host === 'api.example.com' ? { address: '127.0.0.1', port: provider.address().port } : undefined,
    },
  }
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), options)
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 },
    extensions: githubExtensions(githubFixture('example-public/profile')),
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
    for (let tick = 0; tick < 400; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }

  await owner('POST', '/setup/finish', undefined, 204)
  await owner('POST', '/extensions/sources', { url: 'https://github.com/example-public/profile' }, 201)
  const preview = await owner('GET', '/extensions/catalog/release?repository=example-public/profile&version=1.0.0')
  const { version, manifestDigest, githubId, commit } = preview
  const extension = (await owner('POST', '/extensions/installed', { repository: 'example-public/profile', version, manifestDigest, githubId, commit }, 201)).extension

  // Signed out, the module lists nothing, so the connection still tests and saves.
  const config = { name: 'Profile', kind: 'extension', endpoint: 'haku-runtime://profile', extensionId: extension.id, settings: { clientId: 'client-one', clientSecret } }
  assert.equal((await owner('POST', '/integrations/test', config)).result, 'ready')
  const created = await owner('POST', '/integrations', config, 201)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready')
  const signedOut = await owner('GET', `/integrations/${created.id}/sign-in`)
  assert.deepEqual(signedOut.signIn, {
    strategy: 'oauth', provider: 'Example', host: 'accounts.example.com', scopes: ['profile', 'offline'],
    redirectUri: 'https://haku.test/api/v1/integrations/sign-in/callback', signedIn: false, problem: null, revocable: true, device: null,
  })

  // Studio asks for the provider's URL: PKCE, a single-use state, the declared scopes and extra parameters.
  const { authorizeUrl } = await owner('POST', `/integrations/${created.id}/sign-in`)
  const authorize = new URL(authorizeUrl)
  assert.equal(authorize.origin + authorize.pathname, 'https://accounts.example.com/authorize')
  const asked = Object.fromEntries(authorize.searchParams)
  assert.equal(asked.response_type, 'code')
  assert.equal(asked.client_id, 'client-one')
  assert.equal(asked.redirect_uri, signedOut.signIn.redirectUri)
  assert.equal(asked.scope, 'profile offline')
  assert.equal(asked.access_type, 'offline')
  assert.equal(asked.code_challenge_method, 'S256')
  assert.ok(asked.state.length >= 40)

  // The callback needs the Owner's session, so a link someone else opens does nothing.
  const anonymous = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${asked.state}&code=good-code` })
  assert.equal(anonymous.headers.location, '/studio/?signIn=signed-out')

  const back = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${asked.state}&code=good-code&scope=profile`, headers: { cookie: ownerCookie } })
  assert.equal(back.statusCode, 303, back.body)
  assert.equal(back.headers.location, `/studio/integrations/${created.id}?signIn=signed-in`)
  const exchange = seen.find(request => request.url === '/token')
  assert.equal(exchange.form.grant_type, 'authorization_code')
  assert.equal(exchange.form.redirect_uri, signedOut.signIn.redirectUri)
  assert.equal(createHash('sha256').update(exchange.form.code_verifier).digest('base64url'), asked.code_challenge, 'the verifier matches the challenge')
  assert.equal(exchange.headers.authorization, 'Basic ' + Buffer.from(`client-one:${clientSecret}`).toString('base64'), 'the client secret goes only to the token URL')

  // The module restarts signed in and reaches the API with the access token it never sees.
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}/resources`)).items.some(item => item.label === 'Signed in as Jimmy'))
  assert.equal(seen.find(request => request.url === '/me').headers.authorization, 'Bearer access-one')
  const signedIn = await owner('GET', `/integrations/${created.id}/sign-in`)
  assert.equal(signedIn.signIn.signedIn, true)
  assert.ok(!JSON.stringify(signedIn).includes('access-one') && !JSON.stringify(signedIn).includes('refresh-one'), 'tokens never reach Studio')
  const { rows: [row] } = await pool.query('SELECT runtime_oauth FROM haku_v1.integrations WHERE id = $1', [created.id])
  assert.match(row.runtime_oauth, /^v1\./)
  assert.ok(!row.runtime_oauth.includes('refresh-one'), 'tokens are sealed at rest')
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM haku_v1.audit_history WHERE action = 'integration.oauth-sign-in'")).rows[0].n, 1)

  // A state works once; a provider's refusal comes back to the connection's page with its code.
  const replay = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${asked.state}&code=good-code`, headers: { cookie: ownerCookie } })
  assert.equal(replay.headers.location, '/studio/integrations?signIn=OAUTH_STATE_INVALID')
  const again = new URL((await owner('POST', `/integrations/${created.id}/sign-in`)).authorizeUrl).searchParams.get('state')
  const denied = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${again}&error=access_denied`, headers: { cookie: ownerCookie } })
  assert.equal(denied.headers.location, `/studio/integrations/${created.id}?signIn=OAUTH_DENIED&providerError=access_denied`)
  const third = new URL((await owner('POST', `/integrations/${created.id}/sign-in`)).authorizeUrl).searchParams.get('state')
  const bad = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${third}&code=bad-code`, headers: { cookie: ownerCookie } })
  assert.equal(bad.headers.location, `/studio/integrations/${created.id}?signIn=OAUTH_EXCHANGE_FAILED&providerError=invalid_grant`)
  assert.equal((await owner('GET', `/integrations/${created.id}/sign-in`)).signIn.signedIn, true, 'a failed sign-in keeps the one that works')

  // Signing out forgets the tokens and restarts the module signed out.
  await owner('DELETE', `/integrations/${created.id}/sign-in`, undefined, 204)
  assert.equal((await pool.query('SELECT runtime_oauth FROM haku_v1.integrations WHERE id = $1', [created.id])).rows[0].runtime_oauth, null)
  await waitFor(async () => (await owner('GET', `/integrations/${created.id}/sign-in`)).signIn?.signedIn === false)

  // Device sign-in: Studio shows a short code, the Owner enters it on the provider's site, and Haku polls until done.
  const device = await owner('POST', '/integrations', { ...config, name: 'Profile on TV', endpoint: 'haku-runtime://profile-device' }, 201)
  const before = (await owner('GET', `/integrations/${device.id}/sign-in`)).signIn
  assert.equal(before.strategy, 'device')
  assert.equal(before.redirectUri, null, 'nothing to register for a device sign-in')
  assert.equal(before.host, 'api.example.com')
  const started = await owner('POST', `/integrations/${device.id}/sign-in`)
  assert.equal(started.device.userCode, 'WDJB-MJHT')
  assert.equal(started.device.verificationUri, 'https://accounts.example.com/device')
  assert.equal(started.device.status, 'waiting')
  assert.ok(!JSON.stringify(started).includes('device-one'), 'the device code Haku polls with stays on the server')
  const deviceAsked = seen.find(request => request.url === '/device')
  assert.equal(deviceAsked.form.scope, 'profile offline')
  await waitFor(async () => (await owner('GET', `/integrations/${device.id}/sign-in`)).signIn.device.status === 'signed-in')
  assert.equal(devicePolls, 2)
  await waitFor(async () => (await owner('GET', `/integrations/${device.id}/sign-in`)).signIn.signedIn)
  await owner('DELETE', `/integrations/${device.id}/sign-in`, undefined, 204)
  assert.equal((await owner('GET', `/integrations/${device.id}/sign-in`)).signIn.device, null, 'revoking forgets the finished device sign-in')

  // Steps the module writes (HAK-703): the same dialog, and one token that lasts until the module says it is over.
  const plexed = await owner('POST', '/integrations', { ...config, name: 'Plex', endpoint: 'haku-runtime://profile-plex' }, 201)
  const plexSignIn = async () => (await owner('GET', `/integrations/${plexed.id}/sign-in`)).signIn
  assert.deepEqual([(await plexSignIn()).strategy, (await plexSignIn()).redirectUri], ['device', null])
  const pinned = (await owner('POST', `/integrations/${plexed.id}/sign-in`)).device
  assert.deepEqual([pinned.userCode, pinned.verificationUri, pinned.verificationUriComplete], ['HRDN', 'https://plex.tv/link', 'https://www.plex.tv/link/?pin=HRDN'])
  const pinAsked = seen.find(request => request.url === '/api/v2/pins')
  assert.match(pinAsked.headers['x-plex-client-identifier'], /^haku-[0-9a-f-]{36}$/)
  assert.ok(!JSON.stringify(pinned).includes('136115887'), 'what the module polls with stays on the server')
  await waitFor(() => seen.some(request => request.url === '/api/v2/pins/136115887'))
  assert.equal((await plexSignIn()).device.status, 'waiting')
  plex.linked = true
  const plexLabel = async label => (await owner('GET', `/integrations/${plexed.id}/resources`)).items.some(item => item.label === label)
  await waitFor(() => plexLabel('Attic 200'))
  assert.equal((await plexSignIn()).signedIn, true)
  assert.ok(!seen.some(request => request.url === '/api/v2/user'), 'nothing depends on plex.tv while the token works')
  assert.equal(new Set(seen.filter(request => request.url.startsWith('/api/v2/pins')).map(request => request.headers['x-plex-client-identifier'])).size, 1, 'the steps share the connection’s storage')
  // A server that isn't theirs refuses the token, but the sign-in still stands.
  plex.refused = true
  await owner('POST', `/integrations/${plexed.id}/sign-in`)
  await waitFor(() => plexLabel('Attic 401'))
  assert.equal((await plexSignIn()).signedIn, true)
  await owner('DELETE', `/integrations/${plexed.id}/sign-in`, undefined, 204)
  const plexSignedOut = await waitFor(() => seen.find(request => request.url === '/api/v2/users/signout'))
  assert.deepEqual([plexSignedOut.method, plexSignedOut.headers['x-plex-token'], plexSignedOut.headers['x-plex-client-identifier']], ['DELETE', 'plex-token', pinAsked.headers['x-plex-client-identifier']])
  // Once Plex says the token is over, Haku forgets it and asks for a new sign-in.
  plex.ended = true
  await owner('POST', `/integrations/${plexed.id}/sign-in`)
  await waitFor(async () => /ended the sign-in/.test((await plexSignIn()).problem ?? ''))
  assert.equal((await plexSignIn()).signedIn, false)

  // Removing a connection signs out too, with the ID it had stored.
  plex.ended = plex.refused = false
  await owner('POST', `/integrations/${plexed.id}/sign-in`)
  await waitFor(async () => (await plexSignIn()).signedIn)
  const signOuts = () => seen.filter(request => request.url === '/api/v2/users/signout')
  const outBefore = signOuts().length
  await owner('DELETE', `/integrations/${plexed.id}`, undefined, 204)
  await waitFor(() => signOuts().length > outBefore)
  assert.equal(signOuts().at(-1).headers['x-plex-client-identifier'], pinAsked.headers['x-plex-client-identifier'])

  // A standard device sign-in may give one lasting token and no refresh token, as GitHub OAuth apps do.
  lasting = true
  const github = await owner('POST', '/integrations', { ...config, name: 'Lasting', endpoint: 'haku-runtime://profile-device' }, 201)
  await owner('POST', `/integrations/${github.id}/sign-in`)
  await waitFor(async () => (await owner('GET', `/integrations/${github.id}/resources`)).items.some(item => item.label === 'Signed in as Jimmy'))
  assert.ok(!seen.some(request => request.form.grant_type === 'refresh_token'), 'there is nothing to renew it with')

  // At the Owner's own server: they sign in on the address they typed, and removing the connection ends the sign-in there.
  const atHome = await owner('POST', '/integrations', { ...config, name: 'Home', endpoint: 'haku-runtime://profile-address', settings: { ...config.settings, url: 'https://api.example.com' } }, 201)
  assert.equal((await owner('GET', `/integrations/${atHome.id}/sign-in`)).signIn.host, 'api.example.com')
  const homePage = new URL((await owner('POST', `/integrations/${atHome.id}/sign-in`)).authorizeUrl)
  assert.equal(homePage.origin + homePage.pathname, 'https://api.example.com/authorize')
  assert.equal(homePage.searchParams.get('client_id'), 'https://haku.test/')
  const homeBack = await app.inject({ method: 'GET', url: `/api/v1/integrations/sign-in/callback?state=${homePage.searchParams.get('state')}&code=good-code`, headers: { cookie: ownerCookie } })
  assert.equal(homeBack.headers.location, `/studio/integrations/${atHome.id}?signIn=signed-in`)
  assert.equal(seen.findLast(request => request.url === '/token').form.client_id, 'https://haku.test/')
  await waitFor(async () => (await owner('GET', `/integrations/${atHome.id}/resources`)).items.some(item => item.label === 'Signed in as Jimmy'))
  await owner('DELETE', `/integrations/${atHome.id}`, undefined, 204)
  assert.equal((await waitFor(() => seen.find(request => request.url === '/revoke'))).form.token, 'refresh-one')

  // A connection without a sign-in has none to start.
  await owner('DELETE', `/integrations/${created.id}`, undefined, 204)
  await owner('POST', `/integrations/${created.id}/sign-in`, undefined, 404)
})

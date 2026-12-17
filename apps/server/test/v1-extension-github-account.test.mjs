import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// HAK-375: the Owner may connect a GitHub account with the OAuth device flow. Its token goes with GitHub API reads,
// is sealed at rest, and a token GitHub refuses is dropped in favour of anonymous reads.

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-github-account-password'
const repository = 'example-public/haku-sample-metrics'

function fakeGitHub() {
  const state = { polls: 0, approveAfter: 2, deny: false, revoked: new Set(), apiTokens: [], issued: 'gho_' + randomBytes(12).toString('hex') }
  return {
    state,
    device: {
      async requestCode(clientId) {
        assert.equal(clientId, 'test-client-id')
        return { device_code: 'device-123', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 1 }
      },
      async pollToken(clientId, deviceCode) {
        assert.equal(deviceCode, 'device-123')
        state.polls++
        if (state.deny) return { error: 'access_denied' }
        if (state.polls === 1) return { error: 'slow_down', interval: 1 }
        if (state.polls < state.approveAfter) return { error: 'authorization_pending' }
        return { access_token: state.issued, token_type: 'bearer', scope: '' }
      },
      async user(token) {
        assert.equal(token, state.issued)
        return { login: 'octo-owner' }
      },
    },
    async read(path, _limit, _signal, token) {
      state.apiTokens.push(token)
      if (token && state.revoked.has(token)) throw new HttpReadError('httpStatus', 401)
      if (path === '/repos/' + repository) return { id: 91, full_name: repository, private: false, default_branch: 'main' }
      throw new HttpReadError('httpStatus', 404)
    },
    async raw() { throw new HttpReadError('httpStatus', 404) },
  }
}

test('an Owner connects GitHub with the device flow, reads carry its token, and a refused token falls back', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_github_account_' + suffix
  const role = 'haku_github_account_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, unconfigured, inspect
  t.after(async () => {
    await inspect?.end()
    await app?.close()
    await unconfigured?.close()
    await pool?.end()
    try { await dropTestDatabase(admin, name, role) }
    finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  inspect = new pg.Client({ connectionString: url.href })
  await inspect.connect()
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })

  const github = fakeGitHub()
  const code = opaqueToken()
  const cursorKey = randomBytes(32)
  app = createV1App(() => true, false, {
    pool, origin, cursorKey, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    extensions: { githubClientId: 'test-client-id', githubDevice: github.device, githubRead: github.read, githubRaw: github.raw },
  })
  const inject = (target, method, path, payload, cookie) =>
    target.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject(app, 'POST', '/auth/bootstrap', { code, username: 'Owner', password })
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  async function owner(method, path, payload, status = 200, target = app) {
    const response = await inject(target, method, path, payload, ownerCookie)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const waitInterval = () => new Promise(resolve => setTimeout(resolve, 1050))

  assert.deepEqual(await owner('GET', '/extensions/github'), { configured: true, account: null, rejected: false })
  await inject(app, 'GET', '/extensions/github').then(response => assert.equal(response.statusCode, 401))

  // Without a connected account, API reads go anonymously.
  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  assert.deepEqual(github.state.apiTokens, [undefined])

  const flow = await owner('POST', '/extensions/github/device', undefined, 201)
  assert.equal(flow.userCode, 'ABCD-1234')
  assert.equal(flow.verificationUri, 'https://github.com/login/device')
  assert.equal(flow.interval, 1)
  // Asking sooner than GitHub's interval doesn't reach GitHub.
  assert.deepEqual(await owner('POST', '/extensions/github/device/' + flow.flowId), { status: 'pending', interval: 1 })
  assert.equal(github.state.polls, 0)
  await waitInterval()
  assert.equal((await owner('POST', '/extensions/github/device/' + flow.flowId)).status, 'pending', 'slow_down keeps waiting')
  await waitInterval()
  const connected = await owner('POST', '/extensions/github/device/' + flow.flowId)
  assert.equal(connected.status, 'connected')
  assert.equal(connected.account.login, 'octo-owner')
  assert.equal((await owner('POST', '/extensions/github/device/' + flow.flowId)).status, 'expired', 'A finished flow is gone.')

  const account = await owner('GET', '/extensions/github')
  assert.equal(account.account.login, 'octo-owner')
  assert.equal(account.rejected, false)
  assert.ok(!JSON.stringify(account).includes(github.state.issued), 'The token is never returned to Studio.')
  const { rows: [stored] } = await inspect.query('SELECT github_token FROM haku_v1.household_settings')
  assert.match(stored.github_token, /^v1\./)
  assert.ok(!stored.github_token.includes(github.state.issued), 'The token is sealed at rest.')

  // Reads now carry the token. Adding a source reads GitHub afresh.
  const second = 'example-public/haku-sample-metrics'
  await owner('DELETE', '/extensions/sources/' + (await owner('GET', '/extensions/sources')).items[0].id, undefined, 204)
  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + second }, 201)
  assert.equal(github.state.apiTokens.at(-1), github.state.issued)

  // GitHub refuses the token: Haku drops it, reads anonymously, and Studio is told to reconnect.
  github.state.revoked.add(github.state.issued)
  await owner('DELETE', '/extensions/sources/' + (await owner('GET', '/extensions/sources')).items[0].id, undefined, 204)
  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + second }, 201)
  assert.deepEqual(github.state.apiTokens.slice(-2), [github.state.issued, undefined])
  assert.deepEqual(await owner('GET', '/extensions/github'), { configured: true, account: null, rejected: true })

  // Reconnecting clears the warning; disconnecting forgets the token.
  github.state.polls = 0
  github.state.approveAfter = 1
  github.state.issued = 'gho_' + randomBytes(12).toString('hex')
  const again = await owner('POST', '/extensions/github/device', undefined, 201)
  await waitInterval()
  await owner('POST', '/extensions/github/device/' + again.flowId)
  await waitInterval()
  assert.equal((await owner('POST', '/extensions/github/device/' + again.flowId)).status, 'connected')
  assert.equal((await owner('GET', '/extensions/github')).rejected, false)
  await owner('DELETE', '/extensions/github', undefined, 204)
  assert.deepEqual(await owner('GET', '/extensions/github'), { configured: true, account: null, rejected: false })
  const { rows: [cleared] } = await inspect.query('SELECT github_token, github_login FROM haku_v1.household_settings')
  assert.deepEqual(cleared, { github_token: null, github_login: null })
  const { rows: audit } = await inspect.query("SELECT action FROM haku_v1.audit_history WHERE action LIKE 'extension.github.%' ORDER BY sequence")
  assert.deepEqual(audit.map(row => row.action), ['extension.github.connect', 'extension.github.connect', 'extension.github.disconnect'])

  // A denied sign-in ends the flow.
  github.state.polls = 5
  github.state.deny = true
  const denied = await owner('POST', '/extensions/github/device', undefined, 201)
  await waitInterval()
  assert.deepEqual(await owner('POST', '/extensions/github/device/' + denied.flowId), { status: 'denied' })

  // An app without device flow enabled is refused by GitHub, which isn't an outage.
  const requestCode = github.device.requestCode
  github.device.requestCode = async () => ({ error: 'device_flow_disabled', error_description: 'Device Flow must be explicitly enabled for this App' })
  assert.equal((await owner('POST', '/extensions/github/device', undefined, 409)).code, 'GITHUB_APP_REFUSED')
  github.device.requestCode = requestCode

  // A server with no GitHub client offers nothing to connect.
  unconfigured = createV1App(() => true, false, { pool, origin, cursorKey, extensions: { githubRead: github.read, githubRaw: github.raw } })
  assert.equal((await owner('GET', '/extensions/github', undefined, 200, unconfigured)).configured, false)
  assert.equal((await owner('POST', '/extensions/github/device', undefined, 409, unconfigured)).code, 'GITHUB_SIGN_IN_UNAVAILABLE')
})

// API key sign-in through the whole server path (HAK-540), with the read-later example: a key that is wrong or lacks a
// permission is explained and not saved, one that stops working later waits for the Owner, and a new key brings it back.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import pg from 'pg'
import { v1IntegrationProviderSchema, v1IntegrationSchema } from '@haku/contracts'
import { buildRelease } from '../../../packages/sdk/src/release-files.ts'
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
const repository = 'demo/haku-read-later'

async function github() {
  const release = await buildRelease(fileURLToPath(new URL('../../../examples/read-later', import.meta.url)))
  const sha = randomBytes(20).toString('hex')
  const file = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
  const files = new Map([...release.files].map(([path, bytes]) => [`/repos/${repository}/contents/${path}?ref=${sha}`, file(bytes)]))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 304, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('an API key is checked on connecting and on replacing, and waits for the Owner once it stops working', { skip: !database, timeout: 90_000 }, async t => {
  // The Owner's server: which keys it knows, and whether each may read articles.
  const keys = new Map([['good-key-one', true], ['good-key-two', true], ['narrow-key', false]])
  let down = false, asked = 0
  const service = createServer((request, response) => {
    asked++
    const allowed = keys.get(request.headers['x-api-key'])
    response.writeHead(down ? 503 : allowed === undefined ? 401 : allowed ? 200 : 403, { 'content-type': 'application/json' }).end('{"count":12}')
  })
  await new Promise(resolve => service.listen(0, '127.0.0.1', resolve))

  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_apikey_' + suffix, role = name, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    service.closeAllConnections()
    service.close()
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
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), { runtimeTesting: {
    refreshMs: 100, resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: service.address().port }),
  } })
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(await github()),
  })
  await lifecycle.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-api-key-password' })
  const ownerCookie = login.headers['set-cookie'].split(';')[0]
  const answers = []
  async function owner(method, path, payload, status = 200) {
    const response = await inject(method, path, payload, ownerCookie)
    answers.push(response.body)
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

  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const { version, manifestDigest, githubId, commit } = await owner('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.0`)
  const { extension } = await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)

  // Studio learns which setting is the key, and where to create one.
  const providers = (await owner('GET', '/integration-providers')).items.map(item => v1IntegrationProviderSchema.parse(item))
  assert.deepEqual(providers.map(item => item.apiKey), [{ setting: 'apiKey', create: { setting: 'address', path: '/settings/api-keys', scheme: 'http' } }])
  assert.deepEqual(providers.map(item => item.guide), [`https://github.com/${repository}#set-it-up`])

  const add = (apiKey, status) => owner('POST', '/integrations', { name: 'Read later', kind: 'extension', endpoint: 'haku-runtime://demo.read-later', extensionId: extension.id,
    settings: { address: 'articles.lan:8080', apiKey } }, status)
  const explained = problem => [problem.code, problem.testResult, problem.testMessage]
  assert.deepEqual(explained(await add('unknown-key', 422)), ['INTEGRATION_TEST_FAILED', 'invalidCredentials', 'The server doesn’t know this key.'])
  assert.deepEqual(explained(await add('narrow-key', 422)), ['INTEGRATION_TEST_FAILED', 'invalidCredentials', 'This key is missing the articles.read permission.'])
  const { id } = await add('good-key-one', 201)
  const read = async () => v1IntegrationSchema.parse(await owner('GET', `/integrations/${id}`))
  const status = expected => waitFor(async () => { const item = await read(); return item.status === expected && item })
  assert.equal((await status('ready')).problem, undefined)

  // The key is deleted on the server: the connection says so and stops asking.
  keys.delete('good-key-one')
  assert.equal((await status('invalidCredentials')).problem, 'The server doesn’t know this key.')
  assert.equal((await owner('GET', '/integrations')).items[0].problem, 'The server doesn’t know this key.')
  const before = asked
  await sleep(1500)
  assert.equal(asked, before, 'a refused key isn’t tried again by itself')

  // A replacement is checked before it is kept.
  const replace = (apiKey, expected) => owner('PUT', `/integrations/${id}/settings`, { settings: { apiKey } }, expected)
  assert.deepEqual(explained(await replace('narrow-key', 422)), ['INTEGRATION_TEST_FAILED', 'invalidCredentials', 'This key is missing the articles.read permission.'])
  await replace('good-key-two', 200)
  assert.equal((await status('ready')).problem, undefined)

  // A server that is down doesn't stop the Owner from saving a key, and isn't blamed on it.
  down = true
  keys.set('good-key-three', true)
  await replace('good-key-three', 200)
  assert.match((await status('offline')).problem, /answered 503/, 'and the page says why it can’t be reached')
  down = false
  assert.equal((await status('ready')).problem, undefined)

  const logs = JSON.stringify((await owner('GET', `/integrations/${id}/runtime`)).logs ?? [])
  for (const key of [...keys.keys(), 'good-key-one', 'unknown-key']) assert.ok(!answers.join().includes(key) && !logs.includes(key), `${key} never comes back`)
})

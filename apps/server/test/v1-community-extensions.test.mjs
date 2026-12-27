// The community catalog (HAK-763): off until the Owner turns it on, beside the official one, and what happens to an
// extension the Owner had added by hand once the community catalog lists it.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { v1ExtensionBrowseSchema, v1ExtensionInstalledListSchema } from '@haku/contracts'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { fakeGitHubExtensions, githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const temperature = 'example-public/haku-sample-temperature', metrics = 'example-public/haku-sample-metrics'
const example = path => new URL(`../../../examples/${path}/`, import.meta.url)

test('community extensions stay out until turned on, notify by default, and take over from an added repository', { skip: !database, timeout: 90_000 }, async t => {
  const name = 'haku_community_' + randomBytes(8).toString('hex'), rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, updates
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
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
  await seedBuiltins(pool)
  const key = randomBytes(32)
  lifecycle = createIntegrationLifecycle(pool, key, {})
  const entry = (repository, title, version) => ({ repository, title, version })
  const about = { author: 'Kai', description: `Reads a thermometer.${' And says so.'.repeat(10)}` }
  const github = await fakeGitHubExtensions([
    { directory: example('sample-temperature/releases/1.0.0') },
    { directory: example('sample-temperature/releases/1.0.0'), version: '1.0.1' },
    { directory: example('sample-metrics/releases/1.1.0') },
  ], {
    catalog: { repository: 'example-public/official', entries: [entry(metrics, 'Metrics', '1.1.0')] },
    // Listed in both: the official entry wins.
    community: { repository: 'example-public/community', entries: [{ ...entry(temperature, 'Temperature', '1.0.0'), ...about }, { ...entry(metrics, 'Copy', '1.1.0'), ...about }] },
  })
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: key, integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 }, serverVersion: '0.2.0',
    extensions: {
      officialRepository: 'example-public/official', communityRepository: 'example-public/community', ...githubExtensions(github.read),
      updates: { onReady: ready => { updates = ready } },
    },
  })
  await lifecycle.start()
  let cookie
  async function call(method, path, payload, status = 200) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...cookie && { cookie } } })
    assert.equal(response.statusCode, status, `${method} ${path} ${response.body}`)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const browse = async () => v1ExtensionBrowseSchema.parse(await body('GET', '/extensions/catalog'))
  const installed = async () => v1ExtensionInstalledListSchema.parse(await body('GET', '/extensions/installed')).items
  const listed = async () => (await browse()).items.map(item => [item.repository, item.origin])
  async function install(repository) {
    const { version, githubId, commit, manifestDigest, manifest } = await body('GET', `/extensions/catalog/release?repository=${repository}`)
    return body('POST', '/extensions/installed', { repository, version, githubId, commit, manifestDigest, ...manifest.runtime && { allowRuntime: true } }, 201)
  }
  cookie = (await call('POST', '/auth/bootstrap', { code, username: 'Owner', password: 'test-only-community-password' }, 201)).headers['set-cookie'].split(';')[0]

  // Off: offered, but nothing of it is listed or can be installed.
  assert.deepEqual((await browse()).community, { enabled: false, offered: true, status: null })
  assert.deepEqual(await listed(), [[metrics, 'official']])
  await call('GET', `/extensions/catalog/release?repository=${temperature}`, undefined, 404)

  // Hiding the offer is the same as leaving it off for good.
  await call('PUT', '/extensions/community', { enabled: false })
  assert.deepEqual((await browse()).community, { enabled: false, offered: false, status: null })

  // Added by hand and installed, so it follows its newest release.
  const source = await body('POST', '/extensions/sources', { url: 'https://github.com/' + temperature }, 201)
  const { extension } = await install(temperature)
  assert.equal(extension.origin, 'own')
  assert.equal((await browse()).items[1].listedIn, null)
  assert.equal(extension.activeVersion, '1.0.1')

  // On: the Owner's entry still wins until they remove it. The extension itself stays, with its id and version.
  await call('PUT', '/extensions/community', { enabled: true })
  assert.deepEqual((await browse()).community, { enabled: true, offered: false, status: 'ready' })
  assert.deepEqual(await listed(), [[metrics, 'official'], [temperature, 'own']])
  // Discover still shows it under Community.
  assert.deepEqual((await browse()).items.map(item => item.listedIn), ['official', 'community'])
  await updates.check(extension.id)
  assert.equal((await installed())[0].origin, 'own')
  await call('DELETE', '/extensions/sources/' + source.id, undefined, 204)
  const [moved] = await installed()
  assert.deepEqual([moved.id, moved.activeVersion, moved.origin, moved.update.policy], [extension.id, '1.0.1', 'community', 'notify'])
  assert.deepEqual((await browse()).items[1], { repository: temperature, origin: 'community', listedIn: 'community', title: 'Temperature', version: '1.0.0', ...about })

  // It now follows the catalog's pin: the older 1.0.0 is no update.
  assert.equal((await body('GET', `/extensions/installed/${extension.id}/update`)).update, null)

  // Turned off again, an installed one stays and still belongs to the community catalog.
  await call('PUT', '/extensions/community', { enabled: false })
  assert.deepEqual(await listed(), [[metrics, 'official']])
  assert.equal((await installed())[0].origin, 'community')

  // Removed and installed from the community catalog, it takes the pinned release.
  await call('DELETE', '/extensions/installed/' + extension.id, undefined, 204)
  await call('PUT', '/extensions/community', { enabled: true })
  const again = await install(temperature)
  assert.deepEqual([again.extension.origin, again.extension.activeVersion], ['community', '1.0.0'])
  github.state.catalogVersions[temperature] = '1.0.1'
  await updates.check(extension.id)
  assert.equal((await installed())[0].update.candidate.version, '1.0.1')

  // A repository added by hand before the catalog had it, and taken off the list since, is found by the daily check.
  await pool.query(`UPDATE haku_v1.extensions SET origin = 'own' WHERE id = $1`, [extension.id])
  await updates.check(extension.id)
  assert.equal((await installed())[0].origin, 'community')
})

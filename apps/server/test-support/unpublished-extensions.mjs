// A Haku server on its own database for tests of unpublished extensions, with releases made in memory.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'
import { v1ExtensionActivationSchema, v1ExtensionInstalledListSchema, v1ExtensionTestBuildCheckSchema } from '@haku/contracts'
import { packExtensionFile } from '@haku/extension-host/extension-file'
import { sha256 } from '@haku/extension-host/release'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from './database.mjs'
import { githubExtensions } from './fake-github-extensions.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
export const options = { skip: !database, timeout: 90_000 }
export const repository = 'example-public/buses'
export const capability = 'example.buses.arrivals.v1'
export const arrivals = (maximum = 9) => ({
  name: capability, actions: {},
  report: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0, maximum } } },
})
export const widget = ({ release = '1.0.0', label = 'Buses', footprint = '4x2' } = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'example.buses.next', release, title: label,
  inputs: { buses: { capability, optional: true } }, settings: {},
  layouts: [{ footprint, root: { type: 'column', children: [{ type: 'text', text: label }, { type: 'value', value: { ref: 'buses.count' } }] } }],
})
/** Keeps `mark` in its store, so a test sees whose data is there. */
export const moduleWriting = mark => `globalThis.__module = {
  catalog: async ctx => { await ctx.store.set('mark', '${mark}'); return [{ key: 'stop', label: 'Stop', capabilities: ['${capability}'], order: 0 }] },
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: '${capability}', value: { count: 3 } })),
}`

/** A release's files, as \`haku build\` would make them. */
export function release({ id = 'example.buses', from = repository, version = '1.0.0', widgets = [widget({ release: version })], complications = [], capabilities = [arrivals()], module, runtime = {}, icon, icons, images, haku } = {}) {
  const files = new Map()
  const add = (path, bytes) => { files.set(path, Buffer.from(bytes)); return { path, sha256: sha256(Buffer.from(bytes)) } }
  const manifest = {
    formatVersion: 1, id, title: 'Buses', repository: from, version, compatibility: { serverMajor: 1, haku },
    ...(icon ? { iconFile: add('release/icon.png', icon) } : {}),
    ...(icons ? { icons: add('release/icons.json', JSON.stringify({ formatVersion: 1, icons })) } : {}),
    // Images by name: the file's bytes, and a dark version's when given as [light, dark].
    ...(images ? { images: Object.fromEntries(Object.entries(images).map(([name, bytes]) => {
      const [light, dark] = Array.isArray(bytes) ? bytes : [bytes]
      return [name, { file: add(`release/images/${name}.png`, light), ...(dark ? { dark: add(`release/images/${name}.dark.png`, dark) } : {}) }]
    })) } : {}),
    widgets: widgets.map((item, index) => add(`release/${index}.widget.json`, JSON.stringify(item))),
    ...(complications.length ? { complications: complications.map((item, index) => add(`release/${index}.complication.json`, JSON.stringify(item))) } : {}),
    capabilities: capabilities.map((item, index) => add(`release/${index}.capability.json`, JSON.stringify(item))),
    ...(module ? { connection: { settings: [{ key: 'accountKey', label: 'Account key', secret: true }] }, runtime: { module: add('release/runtime.js', module), refreshSeconds: 15, ...runtime } } : {}),
  }
  files.set('haku-extension.json', Buffer.from(JSON.stringify(manifest)))
  return files
}

function githubFixture() {
  const table = new Map()
  const published = []
  return {
    /** True while GitHub doesn't answer. */
    fail: false,
    publish(version, about = {}) {
      const sha = randomBytes(20).toString('hex')
      table.set(`/repos/${repository}`, { id: 404, full_name: repository, private: false, default_branch: 'main' })
      for (const ref of [sha, 'v' + version]) for (const [path, bytes] of release({ version, ...about })) {
        table.set(`/repos/${repository}/contents/${path}?ref=${ref}`, { type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
      }
      table.set(`/repos/${repository}/git/ref/tags/v${version}`, { ref: 'refs/tags/v' + version, object: { type: 'commit', sha } })
      published.unshift({ tag_name: 'v' + version, draft: false, prerelease: false, published_at: null })
    },
    async read(path) {
      if (this.fail) throw new HttpReadError('httpStatus', 502)
      if (path === `/repos/${repository}/releases?per_page=30` && published.length) return published
      if (!table.has(path)) throw new HttpReadError('httpStatus', 404)
      return table.get(path)
    },
  }
}

/** `at` is the server's own address, for a test that reaches it over the network. */
export async function server(t, { at: origin = 'https://haku.test' } = {}) {
  const name = 'haku_test_builds_' + randomBytes(8).toString('hex'), role = name, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, updates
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
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    serverVersion: '0.2.0', extensions: { ...githubExtensions(path => github.read(path)), updates: { onReady: handle => { updates = handle } } },
  })
  await lifecycle.start()
  let cookie
  async function send(method, path, payload, headers = {}) {
    return app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...headers } })
  }
  async function call(method, path, payload, status = 200) {
    const response = await send(method, path, payload)
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const login = await send('POST', '/auth/bootstrap', { code, username: 'Owner', password: 'test-only-test-build-password' })
  cookie = login.headers['set-cookie'].split(';')[0]
  const octets = { 'content-type': 'application/octet-stream' }
  const at = '/extensions/test-builds'
  const file = 'buses.haku'
  async function check(files, status = 200) {
    const response = await send('POST', `${at}/check`, Buffer.isBuffer(files) ? files : packExtensionFile(files), octets)
    assert.equal(response.statusCode, status, response.body)
    return status === 200 ? v1ExtensionTestBuildCheckSchema.parse(response.json()) : response.json()
  }
  async function upload(files, { status = 201, allow = true, digest = sha256(files.get('haku-extension.json')) } = {}) {
    const query = new URLSearchParams({ file, manifestDigest: digest, ...(allow ? { allowRuntime: 'true' } : {}) })
    const response = await send('POST', `${at}?${query}`, packExtensionFile(files), octets)
    assert.equal(response.statusCode, status, response.body)
    return status === 201 ? v1ExtensionActivationSchema.parse(response.json()) : response.json()
  }
  const developer = (enabled = true) => call('PUT', '/extensions/developer-mode', { enabled })
  const list = async () => v1ExtensionInstalledListSchema.parse(await call('GET', '/extensions/installed')).items
  async function installPublished(version) {
    if (!(await call('GET', '/extensions/sources')).items.length) await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
    const { githubId, commit, manifestDigest } = await call('GET', `/extensions/catalog/release?repository=${repository}&version=${version}`)
    return (await call('POST', '/extensions/installed', { repository, version, githubId, commit, manifestDigest, allowRuntime: true }, 201)).extension
  }
  async function takePublished(extension, expectedVersion, status = 200, more = {}) {
    const { update } = await call('GET', `/extensions/installed/${extension.id}/update`)
    const { version, githubId, commit, manifestDigest } = update
    return { update, result: await call('PUT', `/extensions/installed/${extension.id}/release`, { version, githubId, commit, manifestDigest, expectedVersion, allowRuntime: true, ...more }, status) }
  }
  const rows = async (sql, values) => (await pool.query(sql, values)).rows
  async function until(poll) {
    for (let tick = 0; tick < 400; tick++) {
      if (await poll()) return
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }
  /** Changes stored data the way only a migration may. */
  const migrate = async sql => {
    const owner = new pg.Client({ connectionString: Object.assign(new URL(database), { pathname: '/' + name }).href })
    await owner.connect()
    try { await owner.query('SET session_replication_role = replica'); await owner.query(sql) } finally { await owner.end() }
  }
  return { migrate, app, github, send, call, check, upload, developer, list, installPublished, takePublished, rows, until, octets, updates, pool }
}

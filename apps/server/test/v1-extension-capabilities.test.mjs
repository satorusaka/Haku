import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { v1WidgetVersionSchema } from '@haku/contracts'
import { createV1App } from '../src/v1/app.ts'
import { seedV3Builtins } from '../src/v1/modules/widgets/v3-builtins.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '../src/v1/modules/extensions/release.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubRawFromContents } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-capability-password'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })

const graph = {
  name: 'example.contrib.graph.v1',
  report: {
    type: 'object', required: ['total'], properties: {
      total: { type: 'integer', minimum: 0 },
      login: { type: 'string', maxLength: 39, nullable: true },
    },
  },
  actions: { refresh: { args: { type: 'object', properties: {} } } },
}
const feed = {
  name: 'example.contrib.extra.feed.v1',
  report: { type: 'object', properties: { count: { type: 'integer', minimum: 0 } } },
  actions: {},
}
const widget = (key, release, capability = graph.name) => ({
  formatVersion: 3, kind: 'widget', key, release, title: 'Graph', inputs: { contrib: { capability } }, settings: {},
  layouts: [{
    footprint: '4x2',
    root: capability === graph.name
      ? { type: 'column', children: [
        { type: 'text', text: { ref: 'contrib.login' } },
        { type: 'button', action: { input: 'contrib', name: 'refresh' }, args: {}, label: 'Refresh' },
      ] }
      : { type: 'value', value: { ref: 'contrib.count' } },
  }],
})

function githubFixture() {
  const files = new Map()
  const tags = new Map()
  const ids = new Map()
  function release(repository, id, version, { widgets = [], capabilities = [] }) {
    if (!ids.has(repository)) ids.set(repository, 200 + ids.size)
    const sha = randomBytes(20).toString('hex')
    const manifest = {
      formatVersion: 1, id, title: id, repository, version, compatibility: { serverMajor: 1 }, widgets: [], capabilities: [],
    }
    for (const [kind, items] of [['widgets', widgets], ['capabilities', capabilities]]) {
      for (const [index, item] of items.entries()) {
        const path = `${kind}/${index}.json`
        const bytes = jsonBytes(item)
        manifest[kind].push({ path, sha256: sha256(bytes) })
        files.set(`${repository}/${path}?ref=${sha}`, fromFile(bytes))
      }
    }
    files.set(`${repository}/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
    tags.set(`${repository}/git/ref/tags/v${version}`, { ref: 'refs/tags/v' + version, object: { type: 'commit', sha } })
  }
  return {
    release,
    async read(path) {
      const [, repo, tail] = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(path)
      if (!tail && ids.has(repo)) return { id: ids.get(repo), full_name: repo, private: false, default_branch: 'main' }
      if (tail === '/releases?per_page=30') return []
      const found = tail.startsWith('/contents/') ? files.get(repo + '/' + tail.slice('/contents/'.length)) : tags.get(repo + tail)
      if (!found) throw new HttpReadError('httpStatus', 404)
      return found
    },
  }
}

test('extensions register capabilities that imported widgets can use, and names keep their owner', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_capabilities_' + suffix
  const role = 'haku_capability_serve_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app
  t.after(async () => {
    await app?.close()
    await pool?.end()
    try {
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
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
  await seedV3Builtins(pool)

  const github = githubFixture()
  const contrib = 'example-public/contrib'
  const third = 'example-public/third-party'
  const clash = 'example-public/clash'
  const invalid = 'example-public/invalid'
  github.release(contrib, 'example.contrib', '1.0.0', { widgets: [widget('example.contrib.graph', '1.0.0')], capabilities: [graph, feed] })
  const changed = structuredClone(graph)
  changed.report.properties.total.maximum = 1000
  github.release(contrib, 'example.contrib', '1.1.0', { widgets: [widget('example.contrib.graph', '1.0.0')], capabilities: [changed, feed] })
  github.release(contrib, 'example.contrib', '1.2.0', { widgets: [widget('example.contrib.graph', '1.2.0', feed.name)], capabilities: [feed] })
  github.release(third, 'example.third', '1.0.0', { widgets: [widget('example.third.graph', '1.0.0')] })
  github.release(clash, 'example.contrib.extra', '1.0.0', { capabilities: [feed], widgets: [widget('example.contrib.extra.feed', '1.0.0', feed.name)] })
  github.release(invalid, 'example.invalid', '1.0.0', { capabilities: [graph], widgets: [widget('example.invalid.graph', '1.0.0')] })
  github.release(invalid, 'example.invalid', '1.1.0', {
    capabilities: [{ ...graph, name: 'example.invalid.graph.v1', report: { type: 'object', properties: { login: { type: 'string' } } } }],
    widgets: [widget('example.invalid.graph', '1.0.0')],
  })

  // A favourites setting that changes from text to a list (SG bus 2.3.0).
  const listed = 'example-public/listed'
  const count = { name: 'example.listed.count.v1', report: { type: 'object', properties: { count: { type: 'integer', minimum: 0 } } }, actions: {} }
  const listedWidget = (release, favourites) => ({
    formatVersion: 3, kind: 'widget', key: 'example.listed.count', release, title: 'Count',
    inputs: { counter: { capability: count.name, optional: true } }, settings: { favourites, size: { kind: 'text', label: 'Size', default: '' } },
    layouts: [{ footprint: '4x2', root: { type: 'value', value: { ref: 'counter.count' } } }],
  })
  github.release(listed, 'example.listed', '1.0.0', { capabilities: [count], widgets: [listedWidget('1.0.0', { kind: 'text', label: 'Favourites', default: '' })] })
  github.release(listed, 'example.listed', '1.1.0', {
    capabilities: [count], widgets: [listedWidget('1.1.0', { kind: 'list', label: 'Favourites', default: [], max: 12, options: [{ value: '85', label: '85' }] })],
  })

  const code = opaqueToken()
  const key = randomBytes(32)
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: key, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
    extensions: { githubRead: github.read, githubRaw: githubRawFromContents(github.read) },
  })
  let ownerCookie
  async function call(method, path, payload, status = 200) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '3', ...(ownerCookie ? { cookie: ownerCookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/bootstrap', headers: { origin, 'x-haku-widget-format': '3' }, payload: { code, username: 'Owner', password } })
  ownerCookie = login.headers['set-cookie'].split(';')[0]
  const preview = (repository, version, status) => call('GET', `/extensions/catalog/release?repository=${repository}&version=${version}`, undefined, status)
  const approval = ({ repository, version, manifestDigest, githubId, commit }) => ({ repository, version, manifestDigest, githubId, commit })
  for (const repository of [contrib, third, clash, invalid, listed]) await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const install = async (repository, version, status = 201) => call('POST', '/extensions/installed', approval(await preview(repository, version)), status)
  const update = async (extension, version, status = 200) => {
    const { repository: _repository, ...pin } = approval(await call('GET', `/extensions/installed/${extension.id}/release?version=${version}`))
    return call('PUT', `/extensions/installed/${extension.id}/release`, { ...pin, expectedVersion: extension.activeVersion }, status)
  }

  // A capability is named after its extension, and its schema is bounded.
  const misnamed = await preview(invalid, '1.0.0', 422)
  assert.equal(misnamed.code, 'INVALID_EXTENSION_CAPABILITY')
  assert.deepEqual(misnamed.issues.map(issue => issue.path), ['/capabilities/0.json'])
  const unbounded = await preview(invalid, '1.1.0', 422)
  assert.equal(unbounded.code, 'INVALID_EXTENSION_CAPABILITY')
  assert.equal(unbounded.issues[0].path, '/capabilities/0.json/report/properties/login/maxLength')

  // An extension's widgets read only the standard capabilities and the release's own (ADR-042).
  const foreign = await preview(third, '1.0.0', 422)
  assert.equal(foreign.code, 'INVALID_EXTENSION_ARTIFACT')
  assert.equal(foreign.issues[0].code, 'UNKNOWN_CAPABILITY')
  // A widget imported in Studio may use an installed extension's capability.
  const imported = widget('example.import.graph', '1.0.0')
  assert.equal((await call('POST', '/widgets/imports', imported, 422)).code, 'INVALID_WIDGET_PACKAGE')

  // Studio draws a release's widgets against its own capabilities before it is installed, and installed ones after (HAK-362).
  assert.deepEqual((await preview(contrib, '1.0.0')).capabilities.map(item => item.name).sort(), [feed.name, graph.name].sort())
  assert.deepEqual((await call('GET', '/capabilities')).items, [])
  const contribution = (await install(contrib, '1.0.0')).extension
  assert.deepEqual((await call('GET', '/capabilities')).items.map(item => item.name), [feed.name, graph.name].sort())
  const stored = await call('POST', '/widgets/imports', imported, 201)
  assert.ok(v1WidgetVersionSchema.safeParse(stored).success, 'clients accept widget versions that use extension capabilities')
  await call('PUT', `/widgets/${stored.definitionId}/active`, { versionId: stored.id, expectedActiveVersionId: null })

  // Another extension cannot take the name, and a schema change needs a new name.
  const taken = await install(clash, '1.0.0', 409)
  assert.equal(taken.code, 'EXTENSION_CAPABILITY_CONFLICT')
  assert.deepEqual(taken.issues.map(issue => issue.path), ['/capabilities/' + feed.name])
  assert.equal((await update(contribution, '1.1.0', 409)).code, 'EXTENSION_CAPABILITY_CHANGED')

  // A capability that active widgets use stays installed.
  const inUse = await update(contribution, '1.2.0', 409)
  assert.equal(inUse.code, 'EXTENSION_CAPABILITY_IN_USE')
  assert.deepEqual(inUse.issues.map(issue => issue.path), ['/widgets/example.import.graph'])
  assert.equal((await call('DELETE', '/extensions/installed/' + contribution.id, undefined, 409)).code, 'EXTENSION_CAPABILITY_IN_USE')
  await call('DELETE', '/widgets/' + stored.definitionId, undefined, 204)

  // A name keeps its schema for good, even with nothing else reading it: a changed schema needs a new name (HAK-505).
  assert.equal((await update(contribution, '1.1.0', 409)).code, 'EXTENSION_CAPABILITY_CHANGED')
  assert.equal((await call('GET', '/capabilities')).items.find(item => item.name === graph.name).report.properties.total.maximum,
    graph.report.properties.total.maximum)

  const updated = await update(contribution, '1.2.0')
  assert.equal(updated.extension.activeVersion, '1.2.0')
  const { rows } = await pool.query('SELECT name FROM haku_v1.extension_capabilities ORDER BY name')
  assert.deepEqual(rows.map(row => row.name), [feed.name, graph.name], 'a dropped name stays reserved')
  const rolledBack = await call('POST', `/extensions/installed/${contribution.id}/rollback`, { expectedVersion: '1.2.0' })
  assert.equal(rolledBack.extension.activeVersion, '1.0.0')

  // An update that changes a setting's kind drops placed values the new version refuses; the widget uses its default.
  const counter = (await install(listed, '1.0.0')).extension
  const definition = (await call('GET', '/widgets?limit=100')).items.find(item => item.key === 'example.listed.count')
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const display = await call('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Bus' }, 201)
  const draft = await call('GET', '/displays/' + display.id + '/draft')
  const instanceId = randomUUID()
  draft.configuration.pages[0].widgets.push({ id: instanceId, definitionId: definition.id, settings: { favourites: '858, 85', size: 'big' }, bindings: {} })
  draft.configuration.pages[0].layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 4, rows: 2 })
  await call('PUT', '/displays/' + display.id + '/draft', { expectedVersion: 0, configuration: draft.configuration })
  const first = await call('POST', '/displays/' + display.id + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 201)
  assert.equal((await update(counter, '1.1.0')).extension.activeVersion, '1.1.0')
  const { rows: [active] } = await pool.query(`
    SELECT revision.id, revision.document FROM haku_v1.displays AS display
    JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    WHERE display.id = $1`, [display.id])
  assert.notEqual(active.id, first.id)
  assert.deepEqual(active.document.pages[0].widgets[0].settings, { size: 'big' })
  const cleaned = await call('GET', '/displays/' + display.id + '/draft')
  assert.deepEqual(cleaned.configuration.pages[0].widgets[0].settings, { size: 'big' })
  assert.equal(cleaned.version, 2)
})

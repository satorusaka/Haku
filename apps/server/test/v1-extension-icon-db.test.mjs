// An extension's own icon (HAK-592): the server draws its own copy, before and after installing, and never sends the file.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import pg from 'pg'
import sharp from 'sharp'
import { buildRelease } from '../../../packages/sdk/src/release-files.ts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const repository = 'demo/haku-icon'

test('an extension’s icon is redrawn by the server, before and after it is installed', { skip: !database, timeout: 60_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'haku-icon-'))
  const file = await sharp({ create: { width: 512, height: 512, channels: 4, background: '#0b8f5a' } }).png().toBuffer()
  await writeFile(join(folder, 'bus.png'), file)
  const release = await buildRelease(folder, {
    id: 'demo.icon', title: 'Icon', repository, version: '1.0.0', haku: '0.2.0', iconFile: 'bus.png',
    capabilities: [{ name: 'demo.icon.count.v1', report: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0, maximum: 9 } } }, actions: {} }],
  })
  const { sha256: digest } = release.manifest.iconFile
  const sha = randomBytes(20).toString('hex')
  const contents = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
  const files = new Map([sha, 'v1.0.0'].flatMap(ref => [...release.files].map(([path, bytes]) => [`/repos/${repository}/contents/${path}?ref=${ref}`, contents(bytes)])))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 592, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [{ tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: '2026-12-01T00:00:00Z', body: '' }])
  let online = true
  const read = async path => {
    if (!online || !files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }

  const name = 'haku_icon_' + randomBytes(8).toString('hex'), role = name, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app
  t.after(async () => {
    await app?.close()
    await pool?.end()
    await rm(folder, { recursive: true, force: true })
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
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32),
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(read),
  })
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-icon-password' })
  const cookie = login.headers['set-cookie'].split(';')[0]
  const icon = (sha256 = digest) => inject('GET', `/extensions/icon?repository=${repository}&version=1.0.0&digest=${sha256}`, undefined, cookie)
  async function drawn() {
    const response = await icon()
    assert.equal(response.statusCode, 200, response.body)
    assert.equal(response.headers['content-type'], 'image/webp')
    assert.match(response.headers['cache-control'], /immutable/)
    const { format, width, height } = await sharp(response.rawPayload).metadata()
    assert.deepEqual({ format, width, height }, { format: 'webp', width: 192, height: 192 })
  }

  assert.equal((await icon()).statusCode, 404, 'Only a registered repository’s icon is read.')
  assert.equal((await inject('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, cookie)).statusCode, 201)
  await drawn()
  assert.equal((await icon('0'.repeat(64))).statusCode, 404)

  // Discover reads what the release holds the same way, and nothing it could be installed from (HAK-594).
  const summary = await inject('GET', `/extensions/catalog/summary?repository=${repository}`, undefined, cookie)
  assert.equal(summary.statusCode, 200, summary.body)
  const { manifest, capabilities, ...rest } = summary.json()
  assert.deepEqual(rest, { repository, version: '1.0.0', widgets: [], complications: [] })
  assert.equal(manifest.iconFile.sha256, digest)
  assert.equal(capabilities[0].name, 'demo.icon.count.v1')
  assert.equal((await inject('GET', `/extensions/catalog/summary?repository=${repository}&refresh=true`, undefined, cookie)).statusCode, 200)
  assert.equal((await inject('GET', '/extensions/catalog?refresh=true', undefined, cookie)).statusCode, 200)
  assert.equal((await inject('GET', '/extensions/catalog?refresh=yes', undefined, cookie)).statusCode, 400)
  assert.equal((await inject('GET', '/extensions/catalog/summary?repository=demo/other', undefined, cookie)).statusCode, 404)
  assert.equal((await inject('GET', `/extensions/catalog/summary?repository=${repository}`)).statusCode, 401)

  const preview = (await inject('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.0`, undefined, cookie)).json()
  const { version, manifestDigest, githubId, commit } = preview
  assert.equal(preview.icon, undefined)
  const installed = await inject('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit }, cookie)
  assert.equal(installed.statusCode, 201, installed.body)
  const { rows: [{ stored }] } = await pool.query('SELECT icon IS NOT NULL AS stored FROM haku_v1.extension_releases')
  assert.equal(stored, true)
  // Editors see an installed extension's icon in Add widgets. Only the Owner has a release's icon read from GitHub (HAK-644).
  const [space] = (await inject('GET', '/spaces', undefined, cookie)).json().items
  const invite = (await inject('POST', '/invitations', { spaceIds: [space.id] }, cookie)).json()
  const joined = await inject('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password: 'test-only-editor-password' })
  const editor = joined.headers['set-cookie'].split(';')[0]
  const seen = (as, sha256) => inject('GET', `/extensions/icon?repository=${repository}&version=1.0.0&digest=${sha256}`, undefined, as)
  assert.equal((await seen(editor, digest)).statusCode, 200)
  assert.equal((await seen(editor, '0'.repeat(64))).statusCode, 403)
  assert.equal((await seen(undefined, digest)).statusCode, 401)
  await app.close()
  online = false
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), extensions: githubExtensions(read) })
  await drawn()
})

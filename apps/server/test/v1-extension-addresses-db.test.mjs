// A list of secret addresses through the whole server path (HAK-554): a pasted link is checked, saved encrypted, read by
// the module, and never sent back.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { sha256 } from '@haku/extension-host/release'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-runtime-store-password'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })
const page = {
  name: 'example.links.page.v1',
  report: { type: 'object', required: ['text'], properties: { text: { type: 'string', maxLength: 64 } } }, actions: {},
}
const code = `
const read = async (ctx, id) => ctx.settings.pages.find(page => page.id === id).account
  ? String((await ctx.readCalendar(ctx.address('pages', id), { start: '2026-12-22', end: '2026-12-23' })).status) : (await ctx.fetch(ctx.address('pages', id))).text();
globalThis.__module = {
  catalog: async ctx => ctx.settings.pages.map(({ id, label }) => ({ key: id, label, capabilities: ['example.links.page.v1'] })),
  refresh: async (ctx, keys) => Promise.all(keys.map(async key => ({ key, capability: 'example.links.page.v1', value: { text: await read(ctx, key) } }))),
  check: async (ctx, { key, id }) => {
    const response = await ctx.fetch(ctx.address(key, id));
    if (!response.ok) throw new Error('This link doesn’t work any more.');
    return { label: await response.text(), detail: 'A page' };
  },
}`

function githubFixture(repository) {
  const files = new Map()
  const bytes = jsonBytes(page)
  const moduleBytes = Buffer.from(code)
  const sha = randomBytes(20).toString('hex')
  const manifest = {
    formatVersion: 1, id: 'example.links', title: 'Links', repository, version: '1.0.0', compatibility: { serverMajor: 1 },
    widgets: [], capabilities: [{ path: 'capabilities/0.json', sha256: sha256(bytes) }],
    connection: { settings: [{ key: 'pages', label: 'Pages', type: 'addresses', maxItems: 5, addresses: { item: 'page', guides: [{ title: 'Any', steps: ['Copy the link'], account: {} }] } }] },
    runtime: { module: { path: 'runtime/module.js', sha256: sha256(moduleBytes) }, refreshSeconds: 15,
      addresses: [{ setting: 'pages', purpose: 'Reads your pages.' }], calendar: true },
  }
  files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(moduleBytes))
  files.set(`/repos/${repository}/contents/capabilities/0.json?ref=${sha}`, fromFile(bytes))
  files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
  files.set(`/repos/${repository}/git/ref/tags/v1.0.0`, { ref: 'refs/tags/v1.0.0', object: { type: 'commit', sha } })
  files.set(`/repos/${repository}`, { id: 303, full_name: repository, private: false, default_branch: 'main' })
  files.set(`/repos/${repository}/releases?per_page=30`, [])
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('a pasted link is named, saved encrypted, read by the module and never sent back', { skip: !database, timeout: 60000 }, async t => {
  const asked = []
  // A calendar server beside the pages: one account with two calendars, whose password can change.
  let serverPassword = 'app-password-1'
  const dav = (request, response) => {
    if (request.headers.authorization !== 'Basic ' + Buffer.from('alex:' + serverPassword).toString('base64')) {
      return response.writeHead(401, { 'www-authenticate': 'Basic realm="dav"' }).end()
    }
    const item = (href, props) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop></d:propstat></d:response>`
    const calendar = name => item(`/dav/alex/${name}/`, `<d:displayname>${name}</d:displayname><d:resourcetype><c:calendar/></d:resourcetype><a:calendar-color>#34C759</a:calendar-color>`)
    response.writeHead(207).end(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">${
      request.method === 'REPORT' ? '' : request.url === '/dav/alex/' ? calendar('family') + calendar('work') : item(request.url, '<c:calendar-home-set><d:href>/dav/alex/</d:href></c:calendar-home-set>')}</d:multistatus>`)
  }
  const server = createServer((request, response) => {
    asked.push(request.url)
    if (request.headers.host === 'dav.example.com') return request.method === 'GET' ? response.writeHead(404).end() : dav(request, response)
    const name = request.url.match(/^\/secret-([a-z]+)$/)?.[1]
    response.writeHead(name ? 200 : 404).end(name ?? '')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_addresses_' + suffix
  const role = 'haku_addresses_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    server.close()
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
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: server.address().port }) },
  })
  const repository = 'example-public/links'
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle,
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture(repository)),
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

  await owner('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const preview = await owner('GET', '/extensions/catalog/release?repository=' + repository + '&version=1.0.0')
  const { version, manifestDigest, githubId, commit } = preview
  const extension = (await owner('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)).extension

  const link = name => `http://pages.example.com/secret-${name}`

  const check = url => owner('POST', '/integrations/address-check', { extensionId: extension.id, key: 'pages', url })
  assert.deepEqual(await check(link('family')), { result: 'found', label: 'family', detail: 'A page' })
  assert.deepEqual(await check('http://pages.example.com/gone'), { result: 'refused', message: 'This link doesn’t work any more.' })
  assert.deepEqual(await check('mailto:me'), { result: 'refused', message: 'This isn’t a web address.' })
  await owner('POST', '/integrations/address-check', { extensionId: extension.id, key: 'other', url: link('family') }, 404)
  assert.equal((await inject('POST', '/integrations/address-check', { extensionId: extension.id, key: 'pages', url: link('family') })).statusCode, 401)

  const created = await owner('POST', '/integrations', { name: 'Links', kind: 'extension', endpoint: 'haku-runtime://example.links', extensionId: extension.id,
    settings: { pages: JSON.stringify([{ label: 'Family', url: link('family') }]) } }, 201)
  const ready = async () => (await owner('GET', `/integrations/${created.id}`)).status === 'ready'
  await waitFor(ready)
  const shown = async () => JSON.parse((await owner('GET', `/integrations/${created.id}/connection`)).settings.pages.value)
  const [family] = await shown()
  assert.deepEqual(family, { id: family.id, label: 'Family', host: 'pages.example.com' })
  const listed = async () => (await owner('GET', `/integrations/${created.id}/resources`)).items.map(item => [item.key, item.label])
  assert.deepEqual(await listed(), [[family.id, 'Family']])
  assert.doesNotMatch(JSON.stringify((await pool.query('SELECT * FROM haku_v1.integrations')).rows), /secret-family/)
  assert.deepEqual((await owner('GET', `/integrations/${created.id}/access`)).items.map(item => item.text).filter(text => /address/.test(text)), ['Connects to the addresses you enter in Pages'])
  const generation = async () => (await pool.query('SELECT connection_generation AS g FROM haku_v1.integrations WHERE id = $1', [created.id])).rows[0].g
  const save = pages => owner('PUT', `/integrations/${created.id}/settings`, { settings: { pages: JSON.stringify(pages) } })

  // A new name applies to the running module; a new link starts it again with that link.
  const before = await generation()
  await save([{ ...family, label: 'Home' }])
  await waitFor(async () => (await listed())[0]?.[1] === 'Home')
  assert.equal(await generation(), before)
  await save([{ ...family, label: 'Home' }, { label: 'Work', url: link('work') }])
  await waitFor(async () => (await ready()) && (await listed()).length === 2)
  assert.notEqual(await generation(), before)
  assert.ok(asked.includes('/secret-work'))
  assert.deepEqual((await shown()).map(item => item.label), ['Home', 'Work'])
  assert.equal((await shown())[0].id, family.id)

  // Calendars follow the household's days, so another time zone starts the module again.
  const zoned = await generation()
  await owner('PUT', '/household/time-zone', { timeZone: 'Asia/Tokyo' })
  await waitFor(async () => (await ready()) && await generation() !== zoned)

  const refused = await inject('PUT', `/integrations/${created.id}/settings`, { settings: { pages: JSON.stringify([{ url: 'ftp://pages.example.com/secret-ftp' }]) } }, ownerCookie)
  assert.equal(refused.statusCode, 422)
  assert.doesNotMatch(refused.body, /secret-ftp/)

  // A calendar server: the Owner signs in to it, chooses calendars, and nothing sends the password back (HAK-557).
  const typed = 'http://dav.example.com'
  assert.deepEqual(await check(typed), { result: 'signIn' })
  const account = body => owner('POST', '/integrations/address-account', body)
  const signIn = { extensionId: extension.id, key: 'pages', url: typed, username: 'alex' }
  assert.deepEqual(await account({ ...signIn, password: 'wrong' }), { result: 'rejected' })
  const found = await account({ ...signIn, password: serverPassword })
  const [familyCalendar] = found.calendars
  assert.deepEqual(found, { result: 'found', url: typed + '/dav/alex/', calendars: ['family', 'work'].map(label => ({ label, url: `${typed}/dav/alex/${label}/`, color: '#34C759' })) })
  assert.equal((await inject('POST', '/integrations/address-account', { ...signIn, password: serverPassword })).statusCode, 401)

  const links = await shown()
  await save([{ kind: 'account', id: 'acc', label: 'Home server', url: found.url, username: 'alex', password: serverPassword }, ...links, { ...familyCalendar, account: 'acc' }])
  await waitFor(async () => (await ready()) && (await listed()).length === links.length + 1)
  const setting = async () => (await owner('GET', `/integrations/${created.id}/connection`)).settings.pages
  const accounts = async () => (await setting()).accounts
  assert.deepEqual(await accounts(), [{ id: 'acc', label: 'Home server', host: 'dav.example.com', username: 'alex', refused: false }])
  assert.doesNotMatch(JSON.stringify(await setting()), new RegExp(serverPassword))
  const again = { integrationId: created.id, key: 'pages', account: 'acc' }
  assert.deepEqual((await account(again)).calendars.map(({ label, id }) => [label, Boolean(id)]), [['family', true], ['work', false]])
  await owner('POST', '/integrations/address-account', { ...again, account: 'other' }, 404)

  // The server stops taking the password. Studio hears, and a new one brings the calendar back.
  serverPassword = 'app-password-2'
  await owner('POST', `/integrations/${created.id}/reconnect`, undefined, 202)
  await waitFor(async () => (await accounts())[0].refused)
  assert.deepEqual(await account(again), { result: 'rejected' })
  assert.equal((await account({ ...again, password: serverPassword })).result, 'found')
  await save([{ kind: 'account', id: 'acc', password: serverPassword }, ...await shown()])
  await waitFor(async () => (await ready()) && !(await accounts())[0].refused)
  assert.doesNotMatch(JSON.stringify((await pool.query('SELECT * FROM haku_v1.integrations')).rows), /app-password/)
})

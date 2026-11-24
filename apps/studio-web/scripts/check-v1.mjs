import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { connect, createServer as tcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { createServer as tlsServer } from 'node:tls'
import jsQR from 'jsqr'
import pg from 'pg'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { createV1App } from '../../server/src/v1/app.ts'
import { acquireV1Database } from '../../server/src/v1/database.ts'
import { digestToken, opaqueToken } from '../../server/src/v1/modules/identity/sessions.ts'
import { migrateV1Schema, readV1Migrations } from '../../server/src/v1/schema.ts'
import { fakeOidcIssuer } from '../../server/test-support/fake-oidc.mjs'

const fixture = await mkdtemp(join(tmpdir(), 'haku-studio-v1-'))
const output = process.env.HAKU_STUDIO_SCREENSHOTS ?? await mkdtemp(join(tmpdir(), 'haku-studio-flow-'))
await mkdir(output, { recursive: true })
const databaseFiles = join(fixture, 'database')
const pgTool = name => process.env.HAKU_PG_BIN ? join(process.env.HAKU_PG_BIN, name) : name
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const executablePath = process.env.HAKU_CHROMIUM ?? (existsSync(chrome) ? chrome : undefined)
const index = await readFile(new URL('../dist/index.html', import.meta.url))
const assetTypes = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const issuer = fakeOidcIssuer()
const password = 'disposable-studio-browser-password'
const sockets = new Set()
let admin, app, browser, gateway, pool, started

async function listen(server) {
  const listening = once(server, 'listening')
  server.listen(0, '127.0.0.1')
  await listening
  return server.address().port
}

async function capture(page, name) {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height })
    for (const theme of ['dark', 'light']) {
      await page.locator('html').evaluate((root, value) => { root.dataset.theme = value }, theme)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: join(output, `${name}-${width}-${theme}.png`), animations: 'disabled' })
    }
  }
  await page.locator('html').evaluate(root => { root.dataset.theme = 'dark' })
  await page.setViewportSize({ width: 1440, height: 900 })
}

async function signIn(page, origin, username, path = '/studio/') {
  await page.goto(origin + path)
  await page.getByLabel('Username', { exact: true }).fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

try {
  const reservation = tcpServer()
  const pgPort = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  execFileSync(pgTool('initdb'), ['-D', databaseFiles, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'])
  execFileSync(pgTool('pg_ctl'), ['-D', databaseFiles, '-l', join(fixture, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${pgPort} -k ${fixture}`, '-w', 'start'])
  started = true
  const adminUrl = `postgres://postgres@127.0.0.1:${pgPort}/postgres`
  admin = new pg.Client({ connectionString: adminUrl })
  await admin.connect()
  await admin.query('CREATE ROLE studio_browser_serve LOGIN')
  const migration = await acquireV1Database(adminUrl, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), 'studio_browser_serve') }
  finally { await migration.close() }
  pool = new pg.Pool({ connectionString: `postgres://studio_browser_serve@127.0.0.1:${pgPort}/postgres` })
  const cert = join(fixture, 'tls.crt')
  const key = join(fixture, 'tls.key')
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=HakuStudioFixture', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'ignore' })
  gateway = tlsServer({ cert: await readFile(cert), key: await readFile(key) }, socket => {
    const backend = connect(app.server.address().port, '127.0.0.1')
    sockets.add(socket)
    socket.on('error', () => backend.destroy())
    socket.on('close', () => { sockets.delete(socket); backend.destroy() })
    backend.on('error', () => socket.destroy())
    backend.on('close', () => socket.destroy())
    socket.pipe(backend).pipe(socket)
  })
  const origin = `https://127.0.0.1:${await listen(gateway)}`
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), serveStudio: true, serveDisplay: true,
    oidc: issuer.settings, oidcFetch: issuer.providerFetch,
    setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 },
  })
  app.addHook('onRequest', async (request, reply) => {
    const pathname = new URL(request.url, origin).pathname
    const asset = /^\/studio\/assets\/([\w.-]+)$/.exec(pathname)?.[1]
    if (asset && assetTypes[extname(asset)]) {
      return reply.type(assetTypes[extname(asset)]).send(await readFile(new URL(`../dist/assets/${asset}`, import.meta.url)))
    }
    if (pathname === '/studio/' || /^\/studio\/displays(?:\/[^/]+)?$/.test(pathname)) return reply.type('text/html').send(index)
  })
  await app.listen({ host: '127.0.0.1', port: 0 })

  const cookie = response => [response.headers['set-cookie']].flat().filter(Boolean).map(value => value.split(';')[0]).join('; ')
  async function api(path, method = 'GET', payload, session, status = 200) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(session ? { cookie: session } : {}) } })
    assert.equal(response.statusCode, status, `${method} ${path} returned ${response.statusCode}`)
    return response
  }
  const owner = cookie(await api('/auth/bootstrap', 'POST', { username: 'kai', password, code }, undefined, 201))
  const { items: [home] } = (await api('/spaces', 'GET', undefined, owner)).json()
  const kitchen = (await api('/spaces', 'POST', { name: 'Kitchen' }, owner, 201)).json()
  const panel = (await api(`/spaces/${kitchen.id}/displays`, 'POST', { name: 'Kitchen panel' }, owner, 201)).json()
  const hallway = (await api(`/spaces/${home.id}/displays`, 'POST', { name: 'Hallway clock' }, owner, 201)).json()
  const superseded = (await api(`/displays/${panel.id}/pairing-links`, 'POST', undefined, owner, 201)).json().pairingUrl
  await api(`/displays/${panel.id}/pairing-links`, 'POST', undefined, owner, 201)
  await api('/pairings/redeem', 'POST', { displayId: panel.id, code: new URLSearchParams(new URL(superseded).hash.slice(1)).get('pair') }, undefined, 403)
  const invite = (await api('/invitations', 'POST', { spaceIds: [home.id] }, owner, 201)).json()
  await api('/auth/invitations/redeem', 'POST', { username: 'mika', password, code: invite.code }, undefined, 201)
  const linkStart = await api('/auth/oidc/start', 'POST', { intent: 'link', password }, owner)
  await api(issuer.callback(linkStart.json().redirectUrl), 'GET', undefined, `${owner}; ${cookie(linkStart)}`, 303)

  browser = await chromium.launch({ executablePath })
  const newPage = () => browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'UTC' })
  const studio = await newPage()
  await studio.goto(origin + '/studio/')
  await studio.getByRole('heading', { name: 'Sign in to Haku' }).waitFor()
  await capture(studio, 'o2-sign-in')
  await signIn(studio, origin, 'kai')
  await studio.getByRole('link', { name: 'Hallway clock', exact: true }).waitFor()
  await capture(studio, 'f1-displays')
  const filter = studio.getByRole('combobox', { name: 'Filter displays by Space' })
  await filter.click()
  await studio.getByRole('option', { name: 'Kitchen', exact: true }).click()
  await studio.waitForURL(url => url.searchParams.get('space') === kitchen.id)
  await studio.getByRole('link', { name: 'Hallway clock', exact: true }).waitFor({ state: 'hidden' })
  await filter.click()
  await studio.getByRole('option', { name: 'Space: All', exact: true }).click()
  await studio.waitForURL(url => !url.searchParams.has('space'))
  await studio.getByRole('button', { name: 'New display', exact: true }).click()
  await studio.getByLabel('Display name', { exact: true }).fill('Desk clock')
  await capture(studio, 'f2-new-display')
  await studio.getByRole('combobox', { name: 'Space', exact: true }).click()
  await studio.getByRole('option', { name: 'Kitchen', exact: true }).click()

  let rejectLink = true
  await studio.route('**/api/v1/displays/*/pairing-links', route => {
    if (!rejectLink) return route.continue()
    rejectLink = false
    return route.fulfill({ status: 503, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'Service Unavailable', status: 503, code: 'UNAVAILABLE', requestId: '10000000-0000-4000-8000-000000000001' }) })
  })
  await studio.getByRole('button', { name: 'Create display' }).click()
  await studio.getByText('Pairing link couldn’t be created').waitFor()
  await studio.getByRole('button', { name: 'Create new link' }).click()
  const field = studio.getByLabel('Pairing link', { exact: true })
  await field.waitFor()
  const first = await field.inputValue()
  const displayId = new URL(first).pathname.split('/').at(-1)
  const fleet = (await api(`/spaces/${kitchen.id}/displays`, 'GET', undefined, owner)).json().items
  assert.equal(fleet.filter(display => display.name === 'Desk clock').length, 1)

  await admin.query("UPDATE haku_v1.display_pairing_links SET expires_at = now() - interval '1 second' WHERE display_id = $1", [displayId])
  await api('/pairings/redeem', 'POST', { displayId, code: new URLSearchParams(new URL(first).hash.slice(1)).get('pair') }, undefined, 403)
  await studio.clock.setFixedTime(new Date(Date.now() + 601_000))
  await studio.getByText('Pairing link expired').waitFor()
  await studio.clock.setFixedTime(new Date())
  await studio.getByRole('button', { name: 'Create new link' }).click()
  await studio.getByRole('img', { name: 'Pairing QR code' }).waitFor()
  const pairingLink = await field.inputValue()
  assert.notEqual(pairingLink, first)
  for (const theme of ['dark', 'light']) {
    await studio.locator('html').evaluate((root, value) => { root.dataset.theme = value }, theme)
    const png = PNG.sync.read(await studio.getByRole('img', { name: 'Pairing QR code' }).screenshot())
    assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data, pairingLink)
  }
  await capture(studio, 'f3-pair-display')

  const device = await newPage()
  await device.goto(pairingLink)
  await device.getByRole('button', { name: 'Confirm pairing' }).click()
  await device.getByRole('heading', { name: 'Waiting for a publication' }).waitFor()
  const previous = await device.request.get(origin + '/api/v1/runtime/session')
  assert.equal(previous.status(), 200)
  await api('/pairings/redeem', 'POST', { displayId, code: new URLSearchParams(new URL(pairingLink).hash.slice(1)).get('pair') }, undefined, 403)
  await studio.getByText('Display paired', { exact: true }).waitFor()
  await studio.getByRole('button', { name: 'View display details' }).click()
  await studio.getByRole('heading', { name: 'Desk clock' }).waitFor()
  await studio.getByRole('button', { name: 'Pair replacement' }).waitFor()
  await capture(studio, 'f4-display-overview')

  await studio.getByRole('button', { name: 'Pair replacement' }).click()
  await field.waitFor()
  const newLink = await field.inputValue()
  assert.equal((await device.request.get(origin + '/api/v1/runtime/session')).status(), 200)
  const replacement = await newPage()
  await replacement.goto(newLink)
  await replacement.getByRole('button', { name: 'Confirm pairing' }).click()
  await replacement.getByRole('heading', { name: 'Waiting for a publication' }).waitFor()
  assert.equal((await device.request.get(origin + '/api/v1/runtime/session')).status(), 410)
  const current = await replacement.request.get(origin + '/api/v1/runtime/session')
  assert.notEqual((await current.json()).pairingId, (await previous.json()).pairingId)
  await studio.getByText('Display paired', { exact: true }).waitFor()

  const editor = await newPage()
  await signIn(editor, origin, 'mika')
  await editor.getByRole('link', { name: 'Hallway clock', exact: true }).waitFor()
  assert.equal(await editor.getByRole('link', { name: 'Kitchen panel', exact: true }).count(), 0)
  assert.equal(await editor.getByRole('button', { name: 'New display' }).getAttribute('aria-disabled'), 'true')
  await editor.getByRole('link', { name: 'Hallway clock', exact: true }).click()
  await editor.getByRole('heading', { name: 'Hallway clock', exact: true }).waitFor()
  assert.equal((await editor.request.post(`${origin}/api/v1/spaces/${home.id}/displays`, { headers: { origin }, data: { name: 'Rejected' } })).status(), 403)
  assert.equal((await editor.request.post(`${origin}/api/v1/displays/${hallway.id}/pairing-links`, { headers: { origin } })).status(), 403)
  await editor.goto(`${origin}/studio/displays/${panel.id}`)
  await editor.getByRole('heading', { name: 'Display details couldn’t load' }).waitFor()

  const oidc = await newPage()
  await oidc.route('https://issuer.test/authorize?**', route => route.fulfill({ status: 303, headers: { location: `${origin}/api/v1${issuer.callback(route.request().url())}` } }))
  await oidc.goto(origin + '/studio/')
  await oidc.getByRole('button', { name: 'Continue with OpenID Connect' }).click()
  await oidc.getByRole('link', { name: 'Hallway clock', exact: true }).waitFor()
  await oidc.context().clearCookies({ name: 'haku_session' })
  await oidc.getByRole('button', { name: 'Refresh displays' }).click()
  await oidc.getByText('Session ended', { exact: true }).waitFor()
  console.log(`Studio v1 flow passed. Screenshots: ${output}`)
} finally {
  await browser?.close()
  for (const socket of sockets) socket.destroy()
  await app?.close()
  if (gateway) await new Promise(resolve => gateway.close(resolve))
  await pool?.end()
  await admin?.end()
  if (started) execFileSync(pgTool('pg_ctl'), ['-D', databaseFiles, '-m', 'fast', '-w', 'stop'])
  await rm(fixture, { recursive: true, force: true })
}

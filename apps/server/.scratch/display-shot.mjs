// Scratch harness (not committed): publish a v3 page on a real format 3 server, pair a display, then load the built
// production Display in Chromium with its API proxied to that server. Reports come from the lab fixtures.
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import pg from 'pg'
import { chromium } from 'playwright'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { recordIntegrationStatus } from '../src/v1/modules/integrations/lifecycle-store.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { seedV3Builtins } from '../src/v1/modules/widgets/v3-builtins.ts'
import { createV3Measure, startV3Worker } from '../src/v1/modules/widgets/v3-measurement.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { sunTable } from '../src/v1/modules/displays/solar.ts'
import { fixtures } from '../dev/v3/fixtures.mjs'
import { calendarFixtures } from '../dev/v3/calendar-fixtures.mjs'

const dist = process.env.DIST ?? '/tmp/display-dist'
const out = process.env.OUT ?? '/tmp/display-shots'
const theme = process.env.THEME ?? 'dark'
const screen = { widthCssPx: Number(process.env.W ?? 1180), heightCssPx: Number(process.env.H ?? 820) }
mkdirSync(out, { recursive: true })
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const measure = createV3Measure(() => startV3Worker(process.env.HAKU_V3_BROWSER))

const suffix = randomBytes(6).toString('hex')
const name = `haku_shot_${suffix}`, role = `haku_shot_serve_${suffix}`, rolePassword = randomBytes(24).toString('hex')
const admin = new pg.Client({ connectionString: database })
await admin.connect()
await admin.query(`CREATE DATABASE ${name}`)
await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
const url = new URL(database); url.pathname = '/' + name
const migration = await acquireV1Database(url.href, 'migrate', () => {})
try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
const serving = new URL(url); serving.username = role; serving.password = rolePassword
const pool = new pg.Pool({ connectionString: serving.href })
await seedV3Builtins(pool)
const code = opaqueToken()
const app = createV1App(() => true, process.env.LOG === '1', { pool, origin, cursorKey: randomBytes(32), widgets: { format: 3, measure }, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
let ownerCookie
async function call(method, path, payload) {
  const headers = { origin, ...(ownerCookie ? { cookie: ownerCookie } : {}), 'x-haku-widget-format': '3' }
  const body = payload === undefined ? undefined : JSON.stringify(payload)
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await app.inject({ method, url: '/api/v1' + path, payload: body, headers })
  if (response.statusCode >= 300) throw new Error(method + ' ' + path + ' ' + response.statusCode + ' ' + response.body)
  return response.statusCode === 204 ? undefined : response.json()
}
const boot = await app.inject({ method: 'POST', url: '/api/v1/auth/bootstrap', headers: { origin }, payload: { code, username: 'Owner', password: 'shot-harness-password-1' } })
ownerCookie = boot.headers['set-cookie'].split(';')[0]
const spaceId = (await call('GET', '/spaces')).items[0].id
const display = await call('POST', '/spaces/' + spaceId + '/displays', { screen, name: 'Living room' })

// Resources: key = fixture id.
const fixture = id => [...fixtures, ...calendarFixtures()].find(item => item.id === id)
const wanted = { light: 'light', temp: 'temp', plug: 'plug', climate: 'climate', 'fan-level': 'fan-level', round3: 'round3', lamp: 'lamp' }
const cipher = integrationCredentialCipher(randomBytes(32))
const source = await inV1Transaction(pool, db => registerIntegration(db, cipher, { name: 'Household HA', kind: 'home-assistant', endpoint: 'http://127.0.0.1:9', credential: 'token' }, randomUUID()))
const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
const identities = await inV1Transaction(pool, async db => {
  await replaceResourceCatalog(db, source.id, connection.generation, 1, Object.keys(wanted).map(key => ({ key, label: fixture(key).label, capabilities: [fixture(key).capability] })))
  return activeCatalogIdentities(db, source.id)
})
for (const identity of identities) await inV1Transaction(pool, db => setResourceEnabled(db, source.id, identity.id, true))
await recordIntegrationStatus(pool, source.id, connection.generation, 'ready')
const resources = Object.fromEntries(identities.map(item => [item.key, item.id]))
const byResource = Object.fromEntries(identities.map(item => [item.id, fixture(item.key)]))

const { items } = await call('GET', '/widgets?limit=100')
const def = Object.fromEntries(items.map(item => [item.key, item.id]))
const placed = [
  ['haku.day-dial', {}, { col: 0, row: 0, cols: 2, rows: 2 }],
  ['haku.up-next', { schedule: resources.round3 }, { col: 2, row: 0, cols: 4, rows: 2 }],
  ['haku.readout', { sensor: resources.temp }, { col: 6, row: 0, cols: 2, rows: 1 }],
  ['haku.big-date', {}, { col: 6, row: 1, cols: 2, rows: 1 }],
  ['haku.light', { device: resources.light }, { col: 0, row: 2, cols: 2, rows: 2 }],
  ['haku.climate', { zone: resources.climate }, { col: 2, row: 2, cols: 4, rows: 2 }],
  ['haku.switch', { control: resources.plug }, { col: 6, row: 2, cols: 2, rows: 1 }],
  ['haku.lamp', { light: resources.lamp }, { col: 6, row: 3, cols: 2, rows: 1 }],
  ['haku.slider', { control: resources['fan-level'] }, { col: 0, row: 4, cols: 4, rows: 1 }],
  ['haku.month', { calendar: resources.round3 }, { col: 4, row: 4, cols: 2, rows: 2 }],
].map(([key, bindings, at]) => ({ id: randomUUID(), definitionId: def[key], bindings, at, key }))
console.log('missing', JSON.stringify(placed.filter(item => !item.definitionId).map(item => item.key)), items.length, items[0] && Object.keys(items[0]))
const path = '/displays/' + display.id
const profile = (await call('GET', path + '/draft')).configuration.profiles.landscape
console.log('grid', profile.cols, 'x', profile.rows)
let fitting = placed.filter(item => item.at.col + item.at.cols <= profile.cols && item.at.row + item.at.rows <= profile.rows)
const refused = []
let current
for (;;) {
  const draft = await call('GET', path + '/draft')
  draft.configuration.pages[0].widgets = fitting.map(({ id, definitionId, bindings }) => ({ id, definitionId, bindings, settings: {} }))
  draft.configuration.pages[0].layouts.landscape.placements = fitting.map(({ id, at }) => ({ instanceId: id, ...at }))
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  current = await call('GET', path)
  try {
    await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId })
    break
  } catch (error) {
    const issues = JSON.parse(error.message.slice(error.message.indexOf('{'))).issues ?? []
    const bad = new Set(issues.map(issue => Number(/widgets\/(\d+)/.exec(issue.path)?.[1])).filter(Number.isFinite))
    if (!bad.size) throw error
    for (const index of bad) refused.push(fitting[index].key + ' ' + fitting[index].at.cols + 'x' + fitting[index].at.rows + ': ' + issues.find(issue => issue.path.endsWith('/' + index)).message)
    fitting = fitting.filter((_, index) => !bad.has(index))
  }
}
console.log('refused: ' + refused.join(' | '))
current = await call('GET', path)
const link = await call('POST', path + '/pairing-links')
const pairCode = new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair')
const paired = await app.inject({ method: 'POST', url: '/api/v1/pairings/redeem', headers: { origin, 'content-type': 'application/json' }, payload: JSON.stringify({ displayId: display.id, code: pairCode }) })
const device = paired.headers['set-cookie'].split(';')[0]

const now = Date.parse('2026-12-12T02:09:30Z')
/** Fill every bound input with its fixture report and grant its actions. */
function withReports(snapshot) {
  const widgets = snapshot.configuration.pages.flatMap(page => page.widgets)
  return { ...snapshot, widgets: widgets.map(widget => {
    const inputs = {}, availableActions = []
    for (const [key, id] of Object.entries(widget.bindings)) {
      const item = byResource[id]
      if (!item || item.capability === 'calendar.range.v1') continue
      inputs[key] = { availability: 'ready', value: item.report, receivedAt: new Date(now - 60_000).toISOString() }
      for (const action of item.actions ?? []) availableActions.push({ inputKey: key, action })
    }
    return { instanceId: widget.id, inputs, availableActions }
  }) }
}

const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/plain' }
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const context = await browser.newContext({ viewport: { width: screen.widthCssPx, height: screen.heightCssPx }, deviceScaleFactor: Number(process.env.DPR ?? 2), serviceWorkers: 'block', colorScheme: theme, ignoreHTTPSErrors: true })
const page = await context.newPage()
page.on('console', message => { if (message.type() === 'error') console.log('console:', message.text()) })
page.on('response', response => { if (response.status() >= 400) console.log('http', response.status(), response.url()) })
page.on('pageerror', error => console.log('pageerror:', error.message))
await page.clock.setFixedTime(new Date(now))
let snapshotJson, socket, sequence = 0, projection = 0
await context.route('https://haku.test/**', async route => {
  const request = route.request()
  const target = new URL(request.url())
  if (target.pathname.startsWith('/display/')) {
    const file = join(dist, target.pathname.replace(/^\/display\//, ''))
    const body = existsSync(file) && extname(file) ? readFileSync(file) : readFileSync(join(dist, 'index.html'))
    return route.fulfill({ body, contentType: types[extname(file)] ?? 'text/html' })
  }
  if (target.pathname.startsWith('/api/v1/runtime/calendar-range/')) {
    const report = fixture('round3').report
    return route.fulfill({ json: report })
  }
  const headers = { ...request.headers(), cookie: device, origin }
  const response = await app.inject({ method: request.method(), url: target.pathname + target.search, headers, payload: request.postData() ?? undefined })
  let body = response.body
  if (response.statusCode >= 500) console.log('server', target.pathname, body)
  if (target.pathname === '/api/v1/runtime/snapshot' && response.statusCode === 200) { const parsed = withReports(JSON.parse(body)); projection = parsed.projectionVersion; body = snapshotJson = JSON.stringify(parsed) }
  if (target.pathname === '/api/v1/runtime/settings' && response.statusCode === 200) {
    const settings = JSON.parse(body)
    settings.settings.appearance = { ...settings.settings.appearance, mode: theme }
    settings.household = { ...settings.household, timeZone: 'Asia/Singapore', sun: sunTable(1.2903, 103.852, 'Asia/Singapore', new Date(now)) }
    body = JSON.stringify(settings)
  }
  if (request.method() === 'POST' && target.pathname === '/api/v1/runtime/commands') {
    const command = JSON.parse(request.postData())
    console.log('command', command.inputKey, command.action, JSON.stringify(command.args))
    // Like Home Assistant: accepted now, the new state a moment later, then the outcome.
    setTimeout(() => {
      const snapshot = JSON.parse(snapshotJson)
      const widget = snapshot.widgets.find(item => item.instanceId === command.instanceId)
      const input = widget.inputs[command.inputKey]
      input.value = { ...input.value, ...command.args }
      input.receivedAt = new Date(now).toISOString()
      snapshotJson = JSON.stringify(snapshot)
      socket.send(JSON.stringify({ v: 1, seq: ++sequence, type: 'state', revisionId: snapshot.revisionId, projectionVersion: ++projection, widgets: snapshot.widgets }))
      socket.send(JSON.stringify({ v: 1, seq: ++sequence, type: 'command.result', revisionId: snapshot.revisionId, commandId: command.commandId, outcome: 'confirmed' }))
    }, 300)
    return route.fulfill({ status: 202, json: { commandId: command.commandId, status: 'accepted', revisionId: command.revisionId, expiresAt: new Date(Date.now() + 30000).toISOString() } })
  }
  return route.fulfill({ status: response.statusCode, body, headers: { 'content-type': response.headers['content-type'] ?? 'application/json' } })
})
await context.routeWebSocket('wss://haku.test/api/v1/runtime/stream**', ws => {
  const revisionId = current.activeRevisionId
  void call('GET', path).then(latest => {
    socket = ws
    ws.send(JSON.stringify({ v: 1, seq: ++sequence, type: 'sync', revisionId: latest.activeRevisionId, projectionVersion: 0 }))
  })
})
await page.goto(`https://haku.test/display/${display.id}`)
await page.waitForSelector('.hv3', { timeout: 20000 }).catch(() => console.log('no .hv3 tiles'))
await page.waitForTimeout(2500)
await page.screenshot({ path: `${out}/display-${theme}-${screen.widthCssPx}x${screen.heightCssPx}.png` })
console.log('tiles', await page.locator('.hv3').count())
if (process.env.TAP) {
  const tile = page.locator('.hv3').nth(Number(process.env.TAP))
  console.log('tile html', (await tile.evaluate(node => node.outerHTML)).slice(0, 1500))
  console.log('fiber', await tile.evaluate(node => {
    const key = Object.keys(node).find(k => k.startsWith('__reactFiber'))
    let fiber = node[key]
    for (let i = 0; fiber && i < 40; i++, fiber = fiber.return) {
      const props = fiber.memoizedProps
      if (props && props.resources && props.manifest) return JSON.stringify({ onIntent: typeof props.onIntent, resources: props.resources })
    }
    return 'none'
  }))
  page.on('request', request => console.log('req', request.method(), request.url()))
  await tile.locator('button, [role=switch], [role=button]').first().click().catch(error => console.log('click failed', error.message.slice(0, 200)))
  await page.waitForTimeout(800)
  console.log('after', await tile.locator('[role=switch]').first().evaluate(node => node.getAttribute('aria-checked') + ' pending=' + node.dataset.pending + ' disabled=' + node.disabled + ' ' + node.getAttribute('aria-disabled')))
  await page.screenshot({ path: `${out}/display-${theme}-tapped.png` })
}
await browser.close()
await app.close(); await pool.end()
await admin.query(`DROP DATABASE ${name} WITH (FORCE)`); await admin.query(`DROP ROLE ${role}`); await admin.end()
process.exit(0)

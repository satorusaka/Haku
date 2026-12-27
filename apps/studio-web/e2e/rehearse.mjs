// Disposable Server v1 rehearsal for the React Studio (D5). Run through e2e/rehearse.sh, which
// provides throwaway TLS and PostgreSQL. Serves /studio/ from this app's build and proxies every
// other path (API, /health, /display and its WebSocket) to an in-process Server v1.
import { spawn } from 'node:child_process'
import { createHash, X509Certificate, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import { createServer } from 'node:https'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { interactionPolicy, Provider } from 'oidc-provider'
import { createV1App } from '../../../apps/server/src/v1/app.ts'
import { acquireV1Database } from '../../../apps/server/src/v1/database.ts'
import { createDisplayEvents } from '../../../apps/server/src/v1/modules/display-events/engine.ts'
import { syncBundledExtensions } from '../../../apps/server/src/v1/modules/extensions/bundled.ts'
import { newSetupCode, setupLink } from '../../../apps/server/src/v1/modules/identity/bootstrap.ts'
import { opaqueToken } from '../../../apps/server/src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../../../apps/server/src/v1/modules/integrations/lifecycle.ts'
import { createRuntimeCommands } from '../../../apps/server/src/v1/modules/runtime/commands.ts'
import { migrateV1Schema, readV1Migrations } from '../../../apps/server/src/v1/schema.ts'
import { seedBuiltins } from '../../../apps/server/src/v1/modules/widgets/builtins.ts'
import { fakeGitHubDevice, fakeGitHubExtensions, githubRawFromContents } from '../../../apps/server/test-support/fake-github-extensions.mjs'
import { fakeHomeAssistant } from '../../../apps/server/test-support/fake-ha-v1.mjs'
import { fakeCalendar, taskFiles } from './fake-calendars.mjs'
import { fakeOpenMeteo } from './fake-open-meteo.mjs'
import { answerTodoist, todoist, todoistToken } from './fake-todoist.mjs'
import { createTemperatureFixture } from '../../../examples/sample-temperature/provider.mjs'

const root = process.env.HAKU_REHEARSAL_DIR
// A server nobody has set up yet, for guided setup (setup.e2e.ts) or to click through it yourself in serve mode.
const empty = process.env.HAKU_REHEARSAL_EMPTY === '1'
// Plain HTTP at a private address, the way Haku runs with no HAKU_ORIGIN (ADR-043).
const http = process.env.HAKU_REHEARSAL_HTTP === '1'
// The Home Assistant connector also permits cleartext only to private addresses.
const fixtureAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
if (http && !fixtureAddress) throw new Error('A rehearsal over plain HTTP needs a private IPv4 address.')
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const accounts = {
  owner: { username: 'kai', password: 'rehearsal-owner-password' },
  editor: { username: 'mika', password: 'rehearsal-editor-password' },
}

const database = new URL(process.env.HAKU_REHEARSAL_DATABASE)
const admin = new pg.Client({ connectionString: database.href })
const rolePassword = randomBytes(18).toString('hex')
let pool, app, front, issuerServer, commands, integrations, smartRotate, rotateHomeAssistant, closeRotateHomeAssistant, closeHomeAssistant, closeMediaHomeAssistant, sensorHomeAssistant, closeSensorHomeAssistant, listsHomeAssistant, closeListsHomeAssistant, thermometer, github, displayEvents
try {
  await admin.connect()
  await admin.query("CREATE ROLE v1_rehearsal_serve LOGIN PASSWORD '" + rolePassword + "'")
  const lock = await acquireV1Database(database.href, 'migrate', () => {})
  try { await migrateV1Schema(lock.client, await readV1Migrations(), 'v1_rehearsal_serve') } finally { await lock.close() }
  database.username = 'v1_rehearsal_serve'

  database.password = rolePassword
  pool = new pg.Pool({ connectionString: database.href })
  // The built-in widgets, as the server installs them at startup (HAK-329).
  await seedBuiltins(pool)
  await syncBundledExtensions(pool, (id, error) => console.warn(id, error))
  pool.on('error', () => {})

  const [cert, key] = await Promise.all([readFile(root + '/tls.crt'), readFile(root + '/tls.key')])
  // Chrome's service workers need a trusted TLS origin even when a test context ignores certificate errors.
  const certificatePin = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')
  let appPort
  // A server outage as browsers see it (HAK-427): open WebSockets drop and the server stops answering until it's over.
  let outageUntil = 0
  const tunnels = new Set()
  const down = url => Date.now() < outageUntil && !url.pathname.startsWith('/studio') && !url.pathname.startsWith('/__rehearsal/')
  front = (http ? createHttpServer : createServer)(http ? {} : { cert, key }, async (req, res) => {
    const url = new URL(req.url, 'https://rehearsal')
    if (url.pathname === '/__rehearsal/github' && req.method === 'PUT' && github) {
      // Lets the e2e suite take the fake GitHub offline to show the cached catalog.
      let body = ''
      for await (const chunk of req) body += chunk
      Object.assign(github.state, JSON.parse(body))
      res.writeHead(204)
      return res.end()
    }
    if (url.pathname === '/__rehearsal/temperature' && req.method === 'PUT' && thermometer) {
      // Lets the e2e suite change the sample thermometer's reading or take it offline.
      let body = ''
      for await (const chunk of req) body += chunk
      Object.assign(thermometer.state, JSON.parse(body))
      res.writeHead(204)
      return res.end()
    }
    if (url.pathname === '/__rehearsal/outage' && req.method === 'PUT') {
      let body = ''
      for await (const chunk of req) body += chunk
      outageUntil = Date.now() + Math.min(Number(JSON.parse(body).ms) || 0, 60_000)
      for (const tunnel of tunnels) tunnel.destroy()
      return res.writeHead(204).end()
    }
    if (down(url)) return req.socket.destroy()
    if (url.pathname === '/__rehearsal/sensors' && req.method === 'PUT' && sensorHomeAssistant) {
      let body = ''
      for await (const chunk of req) body += chunk
      const { entity, state } = JSON.parse(body)
      const index = sensorHomeAssistant.states.findIndex(item => item.entity_id === entity)
      if (index < 0 || typeof state !== 'string') return res.writeHead(400).end()
      const prior = sensorHomeAssistant.states[index]
      const next = { ...prior, state, last_updated: new Date(Math.max(Date.now(), Date.parse(prior.last_updated) + 1)).toISOString() }
      sensorHomeAssistant.states[index] = next
      sensorHomeAssistant.stateChange(entity, next, prior)
      return res.writeHead(204).end()
    }
    if (url.pathname === '/__rehearsal/lists' && req.method === 'GET' && listsHomeAssistant) {
      // What Home Assistant holds now, so a test sees which list a task was ticked in.
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(listsHomeAssistant.todo))
    }
    if (url.pathname === '/__rehearsal/todoist' && req.method === 'GET') {
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify([...todoist.items.values()]))
    }
    if (url.pathname.startsWith('/__rehearsal/task-files/') && req.method === 'GET') {
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(taskFiles(url.pathname.split('/')[3])))
    }
    if (/^\/__rehearsal\/(media|calendar)\//.test(url.pathname) && req.method === 'PUT' && rotateHomeAssistant) {
      // Lets a test or a person play music and start an event for the Rotate reactions.
      const action = rotateHomeAssistant.actions[url.pathname.slice('/__rehearsal/'.length)]
      action?.(url.searchParams)
      return res.writeHead(action ? 204 : 404).end()
    }
    if (url.pathname === '/studio' || url.pathname.startsWith('/studio/')) {
      // The React build, with the SPA fallback for client routes.
      const relative = normalize(url.pathname.replace(/^\/studio\/?/, '')).replace(/^(\.\.[/\\])+/, '')
      let file = join(dist, relative)
      try {
        if (!(await stat(file)).isFile()) throw new Error('not a file')
      } catch {
        file = join(dist, 'index.html')
      }
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
      return res.end(await readFile(file))
    }
    const upstream = httpRequest({ host: '127.0.0.1', port: appPort, method: req.method, path: req.url, headers: req.headers }, reply => {
      res.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(res)
    })
    upstream.on('error', () => { res.writeHead(502); res.end() })
    req.pipe(upstream)
  })
  // Display runtime and Studio WebSockets.
  front.on('upgrade', (req, socket, head) => {
    if (down(new URL(req.url, 'https://rehearsal'))) return socket.destroy()
    tunnels.add(socket)
    socket.once('close', () => tunnels.delete(socket))
    const backend = connect(appPort, '127.0.0.1', () => {
      backend.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n')
      if (head.length) backend.write(head)
      socket.pipe(backend).pipe(socket)
    })
    backend.on('error', () => socket.destroy())
    socket.on('error', () => backend.destroy())
  })
  // Serve mode uses a fixed port (HAKU_REHEARSAL_PORT, default 8443) so the address stays the same.
  const serve = process.env.HAKU_REHEARSAL_SERVE === '1'
  const port = serve ? Number(process.env.HAKU_REHEARSAL_PORT ?? 8443) : 0
  await new Promise((resolve, reject) => { front.once('error', reject); front.listen(port, http ? fixtureAddress : '127.0.0.1', resolve) })
  const origin = `${http ? `http://${fixtureAddress}` : 'https://127.0.0.1'}:${front.address().port}`

  let issuerCallback
  issuerServer = createServer({ cert, key }, (req, res) => issuerCallback(req, res))
  await new Promise((resolve, reject) => { issuerServer.once('error', reject); issuerServer.listen(0, '127.0.0.1', resolve) })
  const issuer = 'https://127.0.0.1:' + issuerServer.address().port
  const clientId = 'haku-studio-rehearsal'
  const clientSecret = randomBytes(32).toString('hex')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const policy = interactionPolicy.base()
  // Haku requests account selection when linking. The test provider selects an account by
  // asking for a fresh login through its built-in development interaction.
  const selectAccount = new interactionPolicy.Prompt({ name: 'select_account', requestable: true })
  selectAccount.checks.clear()
  policy.add(selectAccount)
  policy.get('login').checks.add(new interactionPolicy.Check(
    'rehearsal_select_account', 'Select a rehearsal account', 'login_required',
    ctx => ctx.oidc.prompts.has('select_account') && ctx.oidc.promptPending('login'),
  ))
  const provider = new Provider(issuer, {
    interactions: { policy },
    clients: [{
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uris: [origin + '/api/v1/auth/oidc/callback'],
      response_types: ['code'],
      grant_types: ['authorization_code'],
      token_endpoint_auth_method: 'client_secret_post',
    }],
    jwks: { keys: [{ ...privateKey.export({ format: 'jwk' }), kid: 'rehearsal', use: 'sig', alg: 'RS256' }] },
    cookies: { keys: [randomBytes(32).toString('hex')] },
    pkce: { required: () => true },
  })
  provider.on('authorization.error', (_ctx, error) => console.error('OIDC authorization:', error.error))
  issuerCallback = provider.callback()


  const temperatureRelease = new URL('../../../examples/sample-temperature/releases/1.0.0/', import.meta.url)
  github = await fakeGitHubExtensions([
    { directory: temperatureRelease },
    { directory: temperatureRelease, version: '1.0.1', tamper: true, latest: false },
    { directory: temperatureRelease, version: '2.0.0', haku: '99.0.0', latest: false },
    // The catalog recommends 1.0.0; 1.1.0 is the latest GitHub release, so it is offered as an update.
    { directory: new URL('../../../examples/sample-temperature/releases/1.1.0/', import.meta.url) },
  ], { catalog: { repository: 'example-public/haku-catalog', entries: [
    { repository: 'example-public/haku-sample-temperature', title: 'Sample temperature readout', version: '1.0.0' },
  ] } })
  integrations = createIntegrationLifecycle(pool, randomBytes(32), {
    runtimeTesting: { ...fakeOpenMeteo, respond: async request => fakeCalendar(request) ?? await answerTodoist(request) ?? fakeOpenMeteo.respond(request) },
  })
  displayEvents = createDisplayEvents(pool, integrations.observations)
  commands = createRuntimeCommands(pool, integrations)
  const code = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin: http ? null : origin, cursorKey: randomBytes(32), serveDisplay: true, serveStudio: true, integrations, commands, displayEvents,
    ...http ? {} : { oidc: { issuer, clientId, clientSecret } },
    // Sample fleet health every five seconds, so the Overview's charts have data within a rehearsal.
    overviewSampleMs: 5000,
    // The sample temperature extension (examples/sample-temperature), served as if from GitHub and listed in a
    // curated catalog. 1.0.1 fails its digest check and 2.0.0 needs a newer Haku, for the release error states.
    serverVersion: '0.2.0',
    extensions: {
      officialRepository: 'example-public/haku-catalog', githubRead: github.read, githubRaw: githubRawFromContents(github.read),
      // "Connect GitHub" (HAK-375) against a fake device flow: the code is approved on the second check.
      githubClientId: 'haku-rehearsal', githubDevice: fakeGitHubDevice(),
    },
    setup: newSetupCode(code), announceSetupCode: value => console.log('New setup link:', setupLink(origin, value)),
  })
  await app.listen({ host: '127.0.0.1', port: 0 })
  await commands.start()
  displayEvents.start()
  appPort = app.server.address().port

  // Provision accounts through the existing v1 setup and invitation flows (D5).
  const call = async (path, { method = 'GET', body, cookie, status } = {}) => {
    const response = await fetch(origin + '/api/v1' + path, {
      method,
      headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (status && response.status !== status) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`)
    return response
  }
  let cookie = ''
  if (!empty) {
    const bootstrap = await call('/auth/bootstrap', { method: 'POST', body: { ...accounts.owner, code }, status: 201 })
    cookie = bootstrap.headers.get('set-cookie').split(';')[0]
    // These scenarios start after guided setup, which setup.e2e.ts covers.
    await call('/setup/finish', { method: 'POST', cookie, status: 204 })
    const { items: [home] } = await (await call('/spaces', { cookie })).json()
    const studioFlat = await (await call('/spaces', { method: 'POST', body: { name: 'Studio flat' }, cookie, status: 201 })).json()
    // One display in each Space, so Editor isolation has something to see and something to miss.
    await call(`/spaces/${home.id}/displays`, { method: 'POST', body: { name: 'Hallway clock' }, cookie, status: 201 })
    await call(`/spaces/${studioFlat.id}/displays`, { method: 'POST', body: { name: 'Office portrait' }, cookie, status: 201 })
    const invitation = await (await call('/invitations', { method: 'POST', body: { spaceIds: [home.id] }, cookie, status: 201 })).json()
    await call('/auth/invitations/redeem', { method: 'POST', body: { ...accounts.editor, code: invitation.code }, status: 201 })
  }
  const homeAssistant = fixtureAddress
    ? await fakeHomeAssistant({ after: cleanup => { closeHomeAssistant = cleanup } }, fixtureAddress)
    : null
  if (homeAssistant) {
    homeAssistant.credential = randomBytes(24).toString('hex')
    homeAssistant.states[0].last_updated = new Date().toISOString()
    homeAssistant.states.push({ ...homeAssistant.states[0], entity_id: 'light.fixture_desk',
      attributes: { friendly_name: 'Fixture desk light' } })
    homeAssistant.registry.push({ id: randomUUID().replaceAll('-', ''), entity_id: 'light.fixture_desk', disabled_by: null })
    // Report device state after accepting a command, as a real provider would.
    homeAssistant.serviceReply = call => {
      const index = homeAssistant.states.findIndex(state => state.entity_id === call.target?.entity_id)
      if (index < 0) return { success: false, error: { code: 'not_found' } }
      const previous = homeAssistant.states[index]
      // A dimmable light: Home Assistant reports brightness 0-255 only while it is on (164 is 64%).
      const on = call.service === 'turn_on'
      const next = { ...previous, state: on ? 'on' : 'off',
        attributes: { ...previous.attributes, brightness: on ? 164 : null },
        last_updated: new Date(Math.max(Date.now(), Date.parse(previous.last_updated) + 1)).toISOString() }
      homeAssistant.states[index] = next
      queueMicrotask(() => homeAssistant.stateChange(next.entity_id, next, previous))
      return { success: true, result: {} }
    }
  }
  // A second provider with one playing speaker and its cover, for the paging scenario (display-paging.e2e.ts). It is kept
  // apart from the first so the other scenarios' resource counts don't change.
  const mediaHomeAssistant = fixtureAddress
    ? await fakeHomeAssistant({ after: cleanup => { closeMediaHomeAssistant = cleanup } }, fixtureAddress)
    : null
  if (mediaHomeAssistant) {
    const { default: sharp } = await import('sharp')
    mediaHomeAssistant.credential = randomBytes(24).toString('hex')
    const picture = '/api/media_player_proxy/media_player.paging_speaker?cache=1'
    mediaHomeAssistant.states = [{
      entity_id: 'media_player.paging_speaker', state: 'playing', last_updated: new Date().toISOString(),
      attributes: { friendly_name: 'Paging speaker', supported_features: 1 | 4 | 16 | 32 | 16384, volume_level: 0.35,
        media_title: 'Blue in Green', media_artist: 'Miles Davis', entity_picture: picture + '&token=rehearsal' },
    }]
    mediaHomeAssistant.registry = [{ id: randomUUID().replaceAll('-', ''), entity_id: 'media_player.paging_speaker', disabled_by: null }]
    mediaHomeAssistant.serviceReply = () => ({ success: true, result: {} })
    // A cover with structure, so a reload or a lost tint is visible in a recording.
    const cover = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><defs><linearGradient id="g" x2="1" y2="1">
      <stop offset="0" stop-color="#1d3fae"/><stop offset="1" stop-color="#c2410c"/></linearGradient></defs>
      <rect width="900" height="900" fill="url(#g)"/><circle cx="450" cy="450" r="260" fill="#fde68a"/></svg>`)
    mediaHomeAssistant.playerToken = 'rehearsal'
    mediaHomeAssistant.images.set(picture + '&token=rehearsal', { type: 'image/png', body: await sharp(cover).png().toBuffer() })
  }
  // A speaker and a calendar for the Rotate reactions (smart-rotate.e2e.ts), driven through /__rehearsal/.
  rotateHomeAssistant = fixtureAddress
    ? await fakeHomeAssistant({ after: cleanup => { closeRotateHomeAssistant = cleanup } }, fixtureAddress)
    : undefined
  if (rotateHomeAssistant) {
    const speaker = 'media_player.living_room'
    const family = 'calendar.family'
    let events = []
    rotateHomeAssistant.credential = randomBytes(24).toString('hex')
    rotateHomeAssistant.states = [
      { entity_id: speaker, state: 'idle', attributes: { friendly_name: 'Living room speaker', supported_features: 1 | 16 | 32 | 16384 } },
      { entity_id: family, state: 'off', attributes: { friendly_name: 'Family' } },
    ].map(state => ({ ...state, last_updated: new Date().toISOString() }))
    rotateHomeAssistant.registry = rotateHomeAssistant.states.map(({ entity_id }) =>
      ({ id: randomUUID().replaceAll('-', ''), entity_id, disabled_by: null }))
    rotateHomeAssistant.serviceReply = call => ({ success: true,
      result: call.domain === 'calendar' ? { context: {}, response: { [family]: { events } } } : {} })
    const set = (entity, state, attributes = {}) => {
      const index = rotateHomeAssistant.states.findIndex(item => item.entity_id === entity)
      const prior = rotateHomeAssistant.states[index]
      const { friendly_name, supported_features } = prior.attributes
      const next = { ...prior, state, attributes: { friendly_name, supported_features, ...attributes },
        last_updated: new Date(Math.max(Date.now(), Date.parse(prior.last_updated) + 1)).toISOString() }
      rotateHomeAssistant.states[index] = next
      rotateHomeAssistant.stateChange(entity, next, prior)
    }
    rotateHomeAssistant.actions = {
      'media/play': () => set(speaker, 'playing', { media_title: 'Morning Light', media_artist: 'The Fixtures', media_duration: 214,
        media_position: 0, media_position_updated_at: new Date().toISOString() }),
      'media/stop': () => set(speaker, 'idle'),
      'calendar/event': query => {
        const start = Date.now() + Number(query.get('inSeconds') ?? 0) * 1000
        events = [{ summary: query.get('title') ?? 'Fixture event', start: new Date(start).toISOString(),
          end: new Date(start + Number(query.get('minutes') ?? 30) * 60_000).toISOString() }]
        set(family, 'on')
      },
      'calendar/clear': () => { events = []; set(family, 'off') },
    }
  }
  if (fixtureAddress) {
    thermometer = createTemperatureFixture()
    thermometer.server.listen(0, fixtureAddress)
    await new Promise(resolve => thermometer.server.once('listening', resolve))
    // Keep sensor discovery and updates independent of the existing light and media rehearsals.
    sensorHomeAssistant = await fakeHomeAssistant({ after: cleanup => { closeSensorHomeAssistant = cleanup } }, fixtureAddress)
    sensorHomeAssistant.credential = randomBytes(24).toString('hex')
    const last_updated = new Date().toISOString()
    sensorHomeAssistant.states = [
      { entity_id: 'sensor.temperature', state: '22.83', last_updated,
        attributes: { friendly_name: 'Fixture temperature', device_class: 'temperature', unit_of_measurement: '°C' } },
      { entity_id: 'binary_sensor.front_door', state: 'off', last_updated,
        attributes: { friendly_name: 'Fixture front door', device_class: 'door' } },
      { entity_id: 'sensor.washer', state: 'ready_to_start', last_updated,
        attributes: { friendly_name: 'Fixture washer', device_class: 'enum' } },
    ]
    sensorHomeAssistant.registry = sensorHomeAssistant.states.map(({ entity_id }) =>
      ({ id: randomUUID().replaceAll('-', ''), entity_id, disabled_by: null }))
    sensorHomeAssistant.displayRegistry = { entities: [{ ei: 'sensor.temperature', dp: 1 }] }
    // Three to-do lists whose tasks can be ticked, for to-do.e2e.ts.
    listsHomeAssistant = await fakeHomeAssistant({ after: cleanup => { closeListsHomeAssistant = cleanup } }, fixtureAddress)
    listsHomeAssistant.credential = randomBytes(24).toString('hex')
    const day = days => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
    const task = (summary, due) => ({ uid: randomUUID(), summary, status: 'needs_action', ...due ? { due } : {} })
    listsHomeAssistant.todo = {
      'todo.home': [task('Book the ferry', day(-1)), task('Water the balcony plants', day(0)), task('Take out the recycling', day(0)), task('Renew the library books', day(1))],
      'todo.work': [task('Send Priya the slides', day(0)), task('Call the dentist', day(0))],
      'todo.groceries': ['6 bananas', 'Spinach', '4 limes', 'Sourdough', '2 oat milk', 'Greek yoghurt'].map(summary => task(summary)),
    }
    listsHomeAssistant.states = [['todo.home', 'Fixture home'], ['todo.work', 'Fixture work'], ['todo.groceries', 'Fixture groceries']].map(([entity_id, friendly_name]) =>
      ({ entity_id, state: String(listsHomeAssistant.todo[entity_id].length), last_updated, attributes: { friendly_name, supported_features: 127 } }))
    listsHomeAssistant.registry = listsHomeAssistant.states.map(({ entity_id }) => ({ id: randomUUID().replaceAll('-', ''), entity_id, disabled_by: null }))
    // Tells everyone who follows the list, as Home Assistant does once a task changed.
    listsHomeAssistant.serviceReply = call => {
      const list = call.target?.entity_id
      const { item, status } = call.service_data ?? {}
      const items = listsHomeAssistant.todo[list]
      if (call.service !== 'update_item' || !items?.some(({ uid }) => uid === item)) return { success: false, error: { code: 'not_found' } }
      const completed = status === 'completed' ? { completed: new Date().toISOString() } : {}
      queueMicrotask(() => listsHomeAssistant.tasksChange(list, listsHomeAssistant.todo[list].map(({ completed: before, ...prior }) =>
        prior.uid === item ? { ...prior, status, ...completed } : { ...prior, ...before ? { completed: before } : {} })))
      return { success: true, result: {} }
    }
  }
  console.log('Rehearsal server ready at', origin)

  if (serve) {
    console.log(`
Disposable Haku is running. Everything is deleted when you press Ctrl+C.

${empty ? `  Setup             ${setupLink(origin, code)}` : `  Studio            ${origin}/studio/
  Owner             ${accounts.owner.username} / ${accounts.owner.password}
  Editor (Home)     ${accounts.editor.username} / ${accounts.editor.password}
  Spaces            Home (with Hallway clock), Studio flat (with Office portrait)`}
  Extensions        Sample temperature readout in the curated catalog (1.0.1 fails its checks, 2.0.0 is incompatible)
  Speaker, calendar ${rotateHomeAssistant ? `Home Assistant at ${rotateHomeAssistant.origin}, token ${rotateHomeAssistant.credential}
                    Play: curl -k -X PUT ${origin}/__rehearsal/media/play` : 'needs a private IPv4 interface'}
  Paging speaker    ${mediaHomeAssistant ? `Home Assistant at ${mediaHomeAssistant.origin}, token ${mediaHomeAssistant.credential} (a playing speaker with a cover)` : 'needs a private IPv4 interface'}
  To-do lists       ${listsHomeAssistant ? `Home Assistant at ${listsHomeAssistant.origin}, token ${listsHomeAssistant.credential}` : 'needs a private IPv4 interface'}
  Todoist           API token ${todoistToken}
  Thermometer       ${thermometer ? `http://${fixtureAddress}:${thermometer.server.address().port}/temperature` : 'needs a private IPv4 interface'}

To add a display, open ${origin}/display in a separate browser window (a private
window or another browser profile) and enter the code it shows in Studio.
`)
    await new Promise(resolve => {
      process.once('SIGINT', resolve)
      process.once('SIGTERM', resolve)
    })
    console.log('Stopping and deleting the disposable server…')
  } else {
    const exitCode = await new Promise(resolve => {
      const child = spawn('npx', ['playwright', 'test', '-c', 'playwright.e2e.config.ts', ...empty ? ['setup.e2e.ts'] : [], ...process.argv.slice(2)], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        stdio: 'inherit',
        env: {
          ...process.env,
          HAKU_E2E_ORIGIN: origin,
          HAKU_E2E_SETUP_CODE: empty ? code : '',
          HAKU_E2E_OIDC_ISSUER: issuer,
          HAKU_E2E_INSECURE_TLS: '1',
          HAKU_E2E_TLS_SPKI: certificatePin,
          HAKU_E2E_OWNER_USERNAME: accounts.owner.username,
          HAKU_E2E_OWNER_PASSWORD: accounts.owner.password,
          HAKU_E2E_OWNER_SESSION: cookie.slice(cookie.indexOf('=') + 1),
          HAKU_E2E_EDITOR_USERNAME: accounts.editor.username,
          HAKU_E2E_EDITOR_PASSWORD: accounts.editor.password,
          HAKU_E2E_HOME_ASSISTANT_ORIGIN: homeAssistant?.origin ?? '',
          HAKU_E2E_HOME_ASSISTANT_TOKEN: homeAssistant?.credential ?? '',
          HAKU_E2E_MEDIA_HOME_ASSISTANT_ORIGIN: mediaHomeAssistant?.origin ?? '',
          HAKU_E2E_MEDIA_HOME_ASSISTANT_TOKEN: mediaHomeAssistant?.credential ?? '',
          HAKU_E2E_SENSOR_HOME_ASSISTANT_ORIGIN: sensorHomeAssistant?.origin ?? '',
          HAKU_E2E_SENSOR_HOME_ASSISTANT_TOKEN: sensorHomeAssistant?.credential ?? '',
          HAKU_E2E_LISTS_HOME_ASSISTANT_ORIGIN: listsHomeAssistant?.origin ?? '',
          HAKU_E2E_LISTS_HOME_ASSISTANT_TOKEN: listsHomeAssistant?.credential ?? '',
          HAKU_E2E_TODOIST_TOKEN: todoistToken,
          HAKU_E2E_ROTATE_HOME_ASSISTANT_ORIGIN: rotateHomeAssistant?.origin ?? '',
          HAKU_E2E_ROTATE_HOME_ASSISTANT_TOKEN: rotateHomeAssistant?.credential ?? '',
          HAKU_E2E_TEMPERATURE_ENDPOINT: thermometer ? `http://${fixtureAddress}:${thermometer.server.address().port}/temperature` : '',
        },
      })
      child.on('exit', resolve)
    })
    process.exitCode = exitCode ?? 1
  }
} finally {
  await displayEvents?.close()
  await commands?.close?.()
  await integrations?.close()
  await closeRotateHomeAssistant?.()
  await closeHomeAssistant?.()
  await closeMediaHomeAssistant?.()
  await closeSensorHomeAssistant?.()
  await closeListsHomeAssistant?.()
  thermometer?.server.closeAllConnections()
  thermometer?.server.close()
  await app?.close()
  front?.close()
  issuerServer?.close()
  await pool?.end()
  await admin.end().catch(() => {})
}

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID, X509Certificate } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer } from 'node:tls'
import pg from 'pg'
import { createV1App } from '../apps/server/src/v1/app.ts'
import { acquireV1Database } from '../apps/server/src/v1/database.ts'
import { syncBundledExtensions } from '../apps/server/src/v1/modules/extensions/bundled.ts'
import { digestToken, opaqueToken } from '../apps/server/src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../apps/server/src/v1/modules/integrations/lifecycle.ts'
import { createRuntimeCommands } from '../apps/server/src/v1/modules/runtime/commands.ts'
import { seedBuiltins } from '../apps/server/src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../apps/server/src/v1/schema.ts'
import { fakeHomeAssistant } from '../apps/server/test-support/fake-ha-v1.mjs'

async function until(description, check, timeout = 12000) {
  const end = Date.now() + timeout
  let error
  while (Date.now() < end) {
    try {
      const result = await check()
      if (result) return result
    } catch (failure) { error = failure }
    await sleep(100)
  }
  throw new Error('Timed out waiting for ' + description, { cause: error })
}
function listen(server) {
  const result = once(server, 'listening')
  server.listen(0, '127.0.0.1')
  return result
}

const root = process.env.HAKU_BROWSER_FIXTURE_DIR
const cert = await readFile(root + '/tls.crt')
const key = await readFile(root + '/tls.key')
const digest = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')
const database = new URL(process.env.HAKU_BROWSER_FIXTURE_DATABASE)
const admin = new pg.Client({ connectionString: database.href })
const rolePassword = randomBytes(18).toString('hex')
let pool, app, server, chrome, websocket, integrations, commands, endProvider
let appPort
const clients = new Set()
try {
  await admin.connect()
  await admin.query("CREATE ROLE v1_browser_serve LOGIN PASSWORD '" + rolePassword + "'")
  const lock = await acquireV1Database(database.href, 'migrate', () => {})
  try { await migrateV1Schema(lock.client, await readV1Migrations(), 'v1_browser_serve') }
  finally { await lock.close() }
  database.username = 'v1_browser_serve'
  database.password = rolePassword
  pool = new pg.Pool({ connectionString: database.href })
  pool.on('error', () => {})
  // Display and Studio speak widget format 1 only (HAK-323, HAK-324), so this server is a fresh install.
  await seedBuiltins(pool)
  await syncBundledExtensions(pool, (_id, error) => { throw error })
  const lanAddress = Object.values(networkInterfaces()).flat().find(address =>
    address?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(address.address))?.address
  assert.ok(lanAddress, 'A private IPv4 interface is required for the simulated provider.')
  const provider = await fakeHomeAssistant({ after(cleanup) { endProvider = cleanup } }, lanAddress)
  const secondEntity = 'light.fixture_rebind'
  const secondLabel = 'Fixture rebind light'
  const secondLight = { ...provider.states[0], entity_id: secondEntity, attributes: { friendly_name: secondLabel } }
  provider.states.push(secondLight)
  provider.registry.push({ id: randomUUID().replaceAll('-', ''), entity_id: secondEntity, disabled_by: null })
  integrations = createIntegrationLifecycle(pool, randomBytes(32))
  commands = createRuntimeCommands(pool, integrations)
  server = createServer({ cert, key }, socket => {
    const backend = connect(appPort, '127.0.0.1')
    clients.add(socket)
    socket.on('error', () => backend.destroy())
    socket.on('close', () => { clients.delete(socket); backend.destroy() })
    backend.on('error', () => socket.destroy())
    backend.on('close', () => socket.destroy())
    socket.pipe(backend).pipe(socket)
  })
  await listen(server)
  const origin = 'https://127.0.0.1:' + server.address().port
  const code = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), serveDisplay: true, serveStudio: true, integrations, commands,
    widgets: { format: 1 },
    setup: { digest: digestToken(code), expiresAt: Date.now() + 600000 } })
  await app.listen({ host: '127.0.0.1', port: 0 })
  await commands.start()
  appPort = app.server.address().port
  assert.equal((await fetch(origin + '/health/ready')).status, 200)
  let ownerCookie
  async function api(path, method = 'GET', body, status = 200) {
    const response = await fetch(origin + '/api/v1' + path, {
      method, headers: { origin, 'x-haku-widget-format': '1', ...(ownerCookie ? { cookie: ownerCookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(response.status, status, await response.clone().text())
    return response
  }
  /** Device-first pairing (HAK-405) without a browser: ask, approve the code onto the display, claim. */
  async function pairThroughApi(displayId) {
    const asked = await (await api('/display-requests', 'POST', { screen: { widthCssPx: 800, heightCssPx: 480, devicePixelRatio: 1 } }, 201)).json()
    await api('/display-requests/approve', 'POST', { code: asked.code, target: { kind: 'existing', displayId } })
    const claimed = await fetch(origin + '/api/v1/display-requests/current/claim', { method: 'POST', headers: { origin, 'x-haku-display-request': asked.secret } })
    assert.equal(claimed.status, 201, await claimed.clone().text())
    return claimed
  }
  const owner = await api('/auth/bootstrap', 'POST', { username: 'Fixture Owner', password: 'ephemeral-browser-fixture-password', code }, 201)
  ownerCookie = owner.headers.get('set-cookie').split(';')[0]
  // Studio opens on Overview once guided setup is over.
  await api('/setup/finish', 'POST', undefined, 204)
  const { items: [{ id: spaceId }] } = await (await api('/spaces')).json()
  const { items: providers } = await (await api('/integration-providers')).json()
  const { extensionId } = providers.find(item => item.title === 'Home Assistant')
  const connection = await (await api('/integrations', 'POST', {
    name: 'Simulated provider', endpoint: provider.origin, kind: 'extension', extensionId, credential: provider.credential,
    allowDeviceControl: false,
  }, 201)).json()
  assert.equal(connection.allowDeviceControl, false)
  const readyResources = await until('both simulated lights', async () => {
    const { items } = await (await api('/integrations/' + connection.id + '/resources')).json()
    return items.length === 2 && items.every(item => item.availability === 'ready') && items
  })
  const resource = readyResources.find(item => item.label === 'Fixture front light')
  const rebind = readyResources.find(item => item.label === secondLabel)
  const { items: definitions } = await (await api('/widgets?limit=1000')).json()
  const light = definitions.find(item => item.key === 'haku.light')
  assert.ok(light)
  const display = await (await api('/spaces/' + spaceId + '/displays', 'POST', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Browser fixture' }, 201)).json()
  const path = '/displays/' + display.id
  const draft = await (await api(path + '/draft')).json()
  const second = { ...structuredClone(draft.configuration.pages[0]), id: randomUUID(), name: 'Second fixture page' }
  const instanceId = randomUUID()
  const home = draft.configuration.pages[0]
  home.widgets.push({ id: instanceId, definitionId: light.id, bindings: { device: resource.id }, settings: { label: 'Porch' } })
  // 2×1 is the Light's capsule switch; larger footprints are brightness sliders. A short name: longer ones overflow
  // the 2×1 Light on 800×480 and refuse publication (HAK-340; the previous commit message called it HAK-333).
  home.layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 2, rows: 1 })
  draft.configuration.pages.push(second)
  draft.configuration.pageOrder.push(second.id)
  await api(path + '/draft', 'PUT', { expectedVersion: draft.version, configuration: draft.configuration })
  const revision = await (await api(path + '/publications', 'POST', { expectedVersion: draft.version + 1, expectedRevisionId: null }, 201)).json()

  chrome = spawn(process.env.HAKU_CHROMIUM, [
    '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', '--user-data-dir=' + root + '/chrome',
    '--ignore-certificate-errors-spki-list=' + digest, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let launchError
  let launchOutput = ''
  let advertisedPort
  chrome.on('error', error => { launchError = error })
  chrome.stderr.setEncoding('utf8')
  chrome.stderr.on('data', chunk => {
    launchOutput = (launchOutput + chunk).slice(-4096)
    advertisedPort ??= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(launchOutput)?.[1]
  })
  const debugPort = await until('Chromium DevTools', async () => {
    if (launchError || chrome.exitCode !== null || chrome.signalCode !== null) return { exited: true }
    const port = advertisedPort ?? (await readFile(root + '/chrome/DevToolsActivePort', 'utf8')).split('\n')[0]
    if (/^\d+$/.test(port)) return { port }
  }, 30000).catch(error => {
    throw new Error('Chromium did not advertise its debugging port. ' + launchOutput, { cause: error })
  })
  if (debugPort.exited) {
    throw new Error('Chromium exited before advertising its debugging port. ' + launchOutput, { cause: launchError })
  }
  const debuggerAddress = await until('a browser tab', async () => {
    const tabs = await (await fetch('http://127.0.0.1:' + debugPort.port + '/json/list')).json()
    return tabs.find(tab => tab.type === 'page')?.webSocketDebuggerUrl
  })
  websocket = new WebSocket(debuggerAddress)
  await once(websocket, 'open')
  const waiting = new Map()
  let command = 0
  websocket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data)
    if (!message.id) return
    const reply = waiting.get(message.id)
    waiting.delete(message.id)
    if (message.error) reply.reject(new Error(message.error.message))
    else reply.resolve(message.result)
  })
  function cdp(method, params = {}) {
    const id = ++command
    const result = Promise.withResolvers()
    waiting.set(id, result)
    websocket.send(JSON.stringify({ id, method, params }))
    return result.promise
  }
  async function evaluate(expression) {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text)
    return r.result.value
  }
  // A settings switch, by its accessible name, such as Home Assistant's device control (HAK-390).
  const toggle = label => until('the ' + label + ' switch', () => evaluate(`
    (() => {
      const node = document.querySelector(${JSON.stringify('[role=switch][aria-label=' + JSON.stringify(label) + ']')})
      if (!node || node.getAttribute('aria-disabled') === 'true') return false
      node.click()
      return true
    })()
  `))
  const click = text => until('the enabled ' + text + ' button', () => evaluate(`
    (() => {
      const button = Array.from(document.querySelectorAll('button:enabled'))
        .find(button => button.textContent.trim() === ${JSON.stringify(text)} || button.getAttribute('aria-label') === ${JSON.stringify(text)})
      if (!button) return false
      button.click()
      return true
    })()
  `))
  // The pager keeps neighbouring pages mounted (ADR-029): the title is the one on screen.
  const pageTitle = () => evaluate('document.querySelector(".react-display-pane[data-slot=\\"0\\"] section.hd-grid")?.ariaLabel')
  const bodyContains = text => evaluate('document.body?.innerText.includes(' + JSON.stringify(text) + ')')
  // React keeps its own copy of an input's value, so set it through the native setter before the input event.
  const setField = (selector, value) => evaluate(`
    (() => {
      const element = document.querySelector(${JSON.stringify(selector)})
      if (!element) throw new Error('Missing test input.')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, ${JSON.stringify(value)})
      element.dispatchEvent(new Event('input', { bubbles: true }))
    })()
  `)
  const heading = () => evaluate('document.querySelector("h1")?.textContent.trim()')
  async function signIn(username, password) {
    await until('the Studio sign-in form', () => evaluate('Boolean(document.querySelector("input[autocomplete=username]"))'))
    await setField('input[autocomplete=username]', username)
    await setField('input[autocomplete=current-password]', password)
    await click('Sign in')
    // Studio lands on Overview.
    await until('the Studio landing page', async () => await heading() === 'Overview')
    await cdp('Page.navigate', { url: origin + '/studio/displays' })
    await until('the Studio display list', async () => await heading() === 'Displays')
  }
  async function signOut() {
    await cdp('Network.clearBrowserCookies')
    await cdp('Page.navigate', { url: origin + '/studio/' })
  }

  await cdp('Network.enable')
  await cdp('Page.navigate', { url: origin + '/studio/' })
  await signIn('Fixture Owner', 'ephemeral-browser-fixture-password')
  await until('the fixture display in the list', () => bodyContains('Browser fixture'))
  // Add display asks for a screen's code; a display without a screen yet comes from Create without a screen.
  await click('Add display')
  await until('the Add display dialog', () => bodyContains('Code on the screen'))
  await click('Create without a screen')
  await until('the new display dialog', () => evaluate('Boolean(document.querySelector("[role=dialog] input[name=name]"))'))
  await setField('[role=dialog] input[name=name]', 'Studio copy target')
  await click('Create display')
  await until('the new display’s overview', async () => await heading() === 'Studio copy target')
  const { items: available } = await (await api('/spaces/' + spaceId + '/displays')).json()
  const copy = available.find(item => item.name === 'Studio copy target')
  assert.ok(copy)

  // A deep link reloads the single-page Studio from the server, not just through client navigation.
  await cdp('Page.navigate', { url: origin + '/studio/displays/' + display.id })
  await until('the primary display’s overview', async () => await heading() === 'Browser fixture')

  const privateSpace = await (await api('/spaces', 'POST', { name: 'Fixture private Space' }, 201)).json()
  await api('/spaces/' + privateSpace.id + '/displays', 'POST', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Owner-only display' }, 201)
  const invite = await (await api('/invitations', 'POST', { spaceIds: [spaceId] }, 201)).json()
  const editorPassword = 'ephemeral-editor-fixture-password'
  const redeemed = await fetch(origin + '/api/v1/auth/invitations/redeem', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ code: invite.code, username: 'Fixture Editor', password: editorPassword }),
  })
  assert.equal(redeemed.status, 201, await redeemed.clone().text())
  const editorCookie = redeemed.headers.get('set-cookie').split(';')[0]
  async function editorApi(path, method = 'GET', body, status = 200) {
    const response = await fetch(origin + '/api/v1' + path, {
      method, headers: { origin, 'x-haku-widget-format': '1', cookie: editorCookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(response.status, status, await response.clone().text())
    return response
  }

  await signOut()
  await signIn('Fixture Editor', editorPassword)
  await until('the Editor’s Space displays', () => bodyContains('Studio copy target'))
  assert.equal(await bodyContains('Owner-only display'), false)
  assert.equal(await evaluate('Boolean(document.querySelector("a[href=\'/studio/integrations\']"))'), false)

  // The Editor copies the published page to the second display, rebinds it and publishes, while writes are off.
  const target = await (await editorApi('/displays/' + copy.id + '/draft')).json()
  const copiedPage = { ...structuredClone(home), id: randomUUID(), name: 'Home (copy)' }
  const copiedWidget = copiedPage.widgets.find(widget => widget.id === instanceId)
  copiedWidget.id = randomUUID()
  copiedWidget.bindings.device = rebind.id
  copiedPage.widgets = [copiedWidget]
  copiedPage.layouts = { landscape: { type: 'grid', placements: [{ instanceId: copiedWidget.id, col: 0, row: 0, cols: 2, rows: 2 }] } }
  // A display added in Studio has no screen size until it's calibrated; choose the 7-inch size, as the editor would.
  target.configuration.profiles.landscape ??= { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8, zoom: 100 }
  target.configuration.defaultOrientation = 'landscape'
  for (const page of target.configuration.pages) page.layouts.landscape ??= { type: 'grid', placements: [] }
  target.configuration.pages.push(copiedPage)
  target.configuration.pageOrder.push(copiedPage.id)
  target.configuration.homePageId ??= copiedPage.id
  await editorApi('/displays/' + copy.id + '/draft', 'PUT', { expectedVersion: target.version, configuration: target.configuration })
  await editorApi('/displays/' + copy.id + '/publications', 'POST', { expectedVersion: target.version + 1, expectedRevisionId: null }, 201)
  const editorPublication = await (await api('/displays/' + copy.id)).json()
  assert.ok(editorPublication.activeRevisionId)
  const editorRevision = await (await api('/displays/' + copy.id + '/publications/' + editorPublication.activeRevisionId)).json()
  assert.equal(editorRevision.configuration.pages.find(page => page.id === copiedPage.id).widgets[0].bindings.device, rebind.id)

  await signOut()
  await signIn('Fixture Owner', 'ephemeral-browser-fixture-password')
  // Home Assistant's device control sits on its Settings tab (HAK-390).
  await cdp('Page.navigate', { url: origin + '/studio/integrations/' + connection.id + '?tab=settings' })
  await toggle('Device control')
  await until('the Owner impact preview', async () => await bodyContains('Allow device control for')
    && await bodyContains('Browser fixture') && await bodyContains('Studio copy target'))
  await click('Cancel')
  assert.equal((await (await api('/integrations/' + connection.id)).json()).allowDeviceControl, false)
  console.log('React Studio served deep links, created and paired displays, kept the Editor in their Space, and previewed both affected displays.')

  const copyPair = await pairThroughApi(copy.id)
  const copyCookie = copyPair.headers.get('set-cookie').split(';')[0]
  async function copyWidget() {
    const response = await fetch(origin + '/api/v1/runtime/snapshot?revisionId=' + editorRevision.id, { headers: { cookie: copyCookie, 'x-haku-widget-format': '1' } })
    assert.equal(response.status, 200, await response.clone().text())
    return (await response.json()).widgets.find(widget => widget.instanceId === copiedPage.widgets[0].id)
  }
  assert.deepEqual((await copyWidget()).availableActions, [])
  assert.deepEqual((await copyWidget()).inputs.device.value, { isOn: false })

  // Every kiosk opens /display (HAK-406): a new browser shows a code, and the Owner adds it onto the display by that code.
  await cdp('Page.navigate', { url: origin + '/display' })
  const shownCode = await until('the pairing screen’s code', () => evaluate(
    '(document.querySelector(".pairing-code")?.getAttribute("aria-label") ?? "").replace(/^Code /, "").replaceAll(" ", "")'))
  await api('/display-requests/approve', 'POST', { code: shownCode, target: { kind: 'existing', displayId: display.id } })
  // Approving sizes a display from its screen, so a new pairing goes straight to its pages with no calibration prompt.
  await until('the Home page through the v1 stream', async () => await pageTitle() === 'Home')
  // The overview reads what the screen shows (HAK-412).
  await until('the screen’s presence report', async () => (await (await api(path + '/screen')).json())?.showing?.pageId === home.id)
  // A control that can't act is aria-disabled, not disabled, so a tap can still explain why (HAK-320).
  const power = selector => evaluate('document.querySelector("article.hw [role=switch]")?.' + selector)
  const blocked = () => evaluate('document.querySelector("article.hw [role=switch]")?.getAttribute("aria-disabled") === "true"')
  // A light that can't be controlled keeps its switch, dimmed, with its state still shown (HAK-320).
  const readOnly = blocked
  // A switch on screen that can act: aria-disabled is absent once its input is ready and writes are on.
  const usable = () => evaluate('(node => Boolean(node) && node.getAttribute("aria-disabled") !== "true")(document.querySelector("article.hw [role=switch]"))')
  const lightValue = () => evaluate('[...document.querySelectorAll("article.hw [role=switch] *")].filter(node => !node.children.length).map(node => node.textContent.trim()).find(text => text === "On" || text === "Off")')
  await until('the read-only light readout with writes off', readOnly)
  // Home Assistant's device control sits on its Settings tab (HAK-390).
  await cdp('Page.navigate', { url: origin + '/studio/integrations/' + connection.id + '?tab=settings' })
  await toggle('Device control')
  await until('the enable confirmation', () => bodyContains('Allow device control for'))
  await click('Allow device control')
  await until('device control enabled in Studio', () => evaluate('document.querySelector("[role=switch][aria-label=\\"Device control\\"]")?.getAttribute("aria-checked") === "true"'))
  assert.deepEqual((await copyWidget()).availableActions, [{ inputKey: 'device', action: 'setLevel' }, { inputKey: 'device', action: 'setPower' }])
  await cdp('Page.navigate', { url: origin + '/display' })
  await until('power control on the existing publication', usable)
  assert.equal((await (await api(path)).json()).activeRevisionId, revision.id)
  await power('click()')
  const call = await until('the simulated light invocation', () => provider.serviceCalls[0])
  assert.deepEqual(call, { type: 'call_service', domain: 'light', service: 'turn_on', target: { entity_id: provider.entityId } })
  const on = { ...provider.states[0], state: 'on', last_updated: '2026-01-01T01:02:03.000002+00:00' }
  provider.stateChange(provider.entityId, on, provider.states[0])
  provider.states = [on, secondLight]
  await until('confirmed provider state', async () => await bodyContains('On') && await usable())
  // The display's edge chevrons are labelled for assistive tech (ADR-029).
  await click('Next page')
  await until('browser navigation', async () => await pageTitle() === 'Second fixture page')
  await click('Home')
  await until('manual return to Home', async () => await pageTitle() === 'Home')
  const off = { ...on, state: 'off', last_updated: new Date().toISOString() }
  provider.stateChange(provider.entityId, off, on)
  provider.states = [off, secondLight]
  await until('an active service worker and stored v1 shell', () => evaluate('Boolean(navigator.serviceWorker.controller)'))
  await api('/integrations/' + connection.id + '/write-policy', 'PUT', { allowDeviceControl: false })
  await until('live policy revocation with state still visible', async () => await readOnly() && await lightValue() === 'Off')
  assert.equal((await (await api(path)).json()).activeRevisionId, revision.id)
  console.log('Chromium rendered state with writes off, controlled one simulated light after enablement, and received revocation without republishing.')

  const network = offline => cdp('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  await network(true)
  await cdp('Page.reload')
  await until('offline reopen from the installed shell', async () => await pageTitle() === 'Home' && await bodyContains('Offline'))
  assert.equal(await blocked(), true)
  // The saved state reopens stale, and the host fades the tile (doc 27).
  assert.equal(await evaluate('document.querySelector("article.hw")?.dataset.faded'), 'true')
  await network(false)
  await until('reconnect to the current publication', async () => await pageTitle() === 'Home' && !await bodyContains('Offline'))
  console.log('Chromium reopened the publication offline with its power control disabled, then reconnected.')

  const { items: [live] } = await (await api(path + '/pairings')).json()
  await api(path + '/pairings/' + live.id, 'DELETE', undefined, 204)
  await until('live revocation back to the pairing screen', () => bodyContains('This screen was unpaired in Studio.'))
  assert.equal(await pageTitle(), undefined)
  await until('removal of the revoked display cache', () => evaluate(`
    new Promise(resolve => {
      const db = indexedDB.open('haku-display-v1', 1)
      db.onsuccess = () => {
        const row = db.result.transaction('display').objectStore('display').get('active')
        row.onsuccess = () => { db.result.close(); resolve(row.result === undefined) }
      }
    })
  `))
  console.log('Chromium received pairing revocation and removed the saved display.')
} finally {
  websocket?.close()
  if (chrome && chrome.exitCode === null) chrome.kill()
  for (const socket of clients) socket.destroy()
  if (server) await new Promise(resolve => server.close(resolve))
  await commands?.close()
  await integrations?.close()
  await endProvider?.()
  await app?.close()
  await pool?.end()
  await admin.end()
}

import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import WebSocket from 'ws'

const origin = process.env.HAKU_ORIGIN
const stateFile = process.env.HAKU_SMOKE_STATE
const studio = '/api/v1/studio'
const display = '/api/v1/display'
const session = (response) => {
  const cookie = response.headers.get('set-cookie')
  assert.match(cookie, /; Secure(?:;|$)/)
  assert.match(cookie, /; HttpOnly(?:;|$)/)
  return cookie.split(';')[0]
}

async function request(method, path, status, body, cookie) {
  const response = await fetch(origin + path, {
    method,
    headers: { origin, ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  assert.equal(response.status, status, method + ' ' + path)
  return response
}

function nextFrame(socket, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('Timed out waiting for ' + type)), 8000)
    function finish(error, frame) {
      clearTimeout(timer)
      socket.off('message', onMessage).off('error', finish).off('close', onClose)
      if (error) reject(error)
      else resolve(frame)
    }
    function onMessage(raw) {
      const frame = JSON.parse(raw.toString())
      if (frame.type === type) finish(null, frame)
    }
    function onClose() {
      finish(Error('WSS closed before ' + type))
    }
    socket.on('message', onMessage).on('error', finish).on('close', onClose)
  })
}

async function verifyDisplay(state, sendCommand) {
  const { activeRevisionId } = await (await request('GET', display + '/session', 200, undefined, state.kiosk)).json()
  assert.equal(activeRevisionId, state.revisionId)
  const socket = new WebSocket(origin.replace(/^https:/, 'wss:') + display + '/stream', {
    origin,
    headers: { cookie: state.kiosk },
  })
  try {
    const frame = await nextFrame(socket, 'display.state')
    assert.equal(frame.revisionId, state.revisionId)
    assert.equal(frame.widgets[0].instanceId, state.instanceId)
    assert.equal(frame.widgets[0].powerAllowed, true)
    if (sendCommand) {
      const commandId = randomUUID()
      const payload = { commandId, revisionId: state.revisionId, instanceId: state.instanceId, action: 'setPower', args: { isOn: true } }
      const [result] = await Promise.all([
        nextFrame(socket, 'command.result'),
        request('POST', display + '/commands', 202, payload, state.kiosk),
      ])
      assert.equal(result.commandId, commandId)
      assert.equal(result.outcome, 'confirmed')
    }
  } finally {
    socket.close()
  }
}

await request('GET', '/health/ready', 200)
assert.match(await (await request('GET', '/studio/', 200)).text(), /Haku Studio/)
await request('GET', '/display/sw.js', 200)

if (process.argv[2] === 'seed') {
  const username = 'compose-owner'
  const password = randomBytes(20).toString('hex')
  const owner = session(await request('POST', studio + '/auth/setup', 201, { code: process.env.HAKU_SMOKE_SETUP_CODE, username, password }))
  const { id } = await (await request('POST', studio + '/displays', 201, { name: 'Compose smoke' }, owner)).json()
  const url = studio + '/displays/' + id
  const instanceId = randomUUID()
  const resourceId = 'fixture-light'
  const initial = await (await request('GET', url + '/draft', 200, undefined, owner)).json()
  const page = initial.config.pages[0]
  page.widgets.push({ id: instanceId, definitionId: 'builtin.light', settings: { label: 'Smoke light' }, bindings: { light: resourceId } })
  page.layouts.landscape.placements.push({ instanceId, col: 0, row: 0, cols: 2, rows: 2 })
  const { draftVersion } = await (await request('PUT', url + '/draft', 200, { expectedDraftVersion: initial.draftVersion, config: initial.config }, owner)).json()
  const { revisionId } = await (await request('POST', url + '/publish', 201, { expectedDraftVersion: draftVersion, expectedActiveRevisionId: null }, owner)).json()
  await request('PUT', url + '/control-grants/' + instanceId, 204, { expectedActiveRevisionId: revisionId, resourceId, action: 'setPower', enabled: true }, owner)
  const link = await (await request('POST', url + '/pairing-links', 201, {}, owner)).json()
  assert.equal(link.launchUrl, origin + '/display/' + id)
  assert.match(await (await request('GET', '/display/' + id, 200)).text(), /Haku Display/)
  const token = new URLSearchParams(new URL(link.url).hash.slice(1)).get('pair')
  assert.ok(token)
  const kiosk = session(await request('POST', '/api/v1/pairings/redeem', 201, { displayId: id, token }))
  await request('POST', url + '/pairing-links', 201, {}, owner)
  const state = { id, instanceId, revisionId, owner, kiosk }
  await verifyDisplay(state, true)
  writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 })
} else {
  const state = JSON.parse(readFileSync(stateFile, 'utf8'))
  const displays = await (await request('GET', studio + '/displays', 200, undefined, state.owner)).json()
  assert.ok(displays.some((item) => item.id === state.id && item.activeRevisionId === state.revisionId))
  await verifyDisplay(state, false)
}

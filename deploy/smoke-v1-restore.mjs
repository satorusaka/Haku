import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const { HAKU_ORIGIN: origin, HAKU_SMOKE_OWNER_PASSWORD: password, HAKU_SMOKE_OWNER_USER: username = 'compose-owner' } = process.env
const fixtureName = 'Restore rehearsal'
const mode = process.argv[2]
const upstream = process.env.HAKU_SMOKE_UPSTREAM ?? (mode === 'continuity' ? origin : 'http://127.0.0.1:8080')
const request = (path, method = 'GET', input, cookie) => fetch(upstream + '/api/v1' + path, {
  method,
  headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...(input ? { 'content-type': 'application/json' } : {}) },
  body: input ? JSON.stringify(input) : undefined,
  signal: AbortSignal.timeout(10000),
})
async function expect(response, status) {
  assert.equal(response.status, status, await response.clone().text())
  return response.json()
}
const cookieFrom = response => response.headers.get('set-cookie').split(';')[0]
const screen = { widthCssPx: 800, heightCssPx: 480, devicePixelRatio: 1 }
const claim = secret => fetch(upstream + '/api/v1/display-requests/current/claim', {
  method: 'POST', headers: { origin, 'x-haku-display-request': secret }, signal: AbortSignal.timeout(10000),
})
/** Device-first pairing (HAK-405): the screen asks, the Owner approves its code onto the display. Returns its secret. */
async function approvedRequest(owner, displayId) {
  const asked = await expect(await request('/display-requests', 'POST', { screen }), 201)
  await expect(await owner('/display-requests/approve', 'POST', { code: asked.code, target: { kind: 'existing', displayId } }), 200)
  return asked.secret
}
const signIn = async () => {
  const response = await request('/auth/session', 'POST', { username, password })
  assert.equal((await expect(response, 200)).role, 'owner')
  return cookieFrom(response)
}

if (mode === 'prepare') {
  const ownerCookie = await signIn()
  const owner = (path, method, input) => request(path, method, input, ownerCookie)
  const { items: [{ id: spaceId }] } = await expect(await owner('/spaces'), 200)
  const display = await expect(await owner('/spaces/' + spaceId + '/displays', 'POST', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: fixtureName }), 201)
  const path = '/displays/' + display.id
  const draft = await expect(await owner(path + '/draft'), 200)
  const revision = await expect(await owner(path + '/publications', 'POST',
    { expectedVersion: draft.version, expectedRevisionId: null }), 201)
  const redeemed = await claim(await approvedRequest(owner, display.id))
  assert.equal((await expect(redeemed, 201)).activeRevisionId, revision.id)
  // An approval nobody has collected yet: the restored server must not hand it out.
  const unusedRequest = await approvedRequest(owner, display.id)
  const invitation = await expect(await owner('/invitations', 'POST', { spaceIds: [spaceId] }), 201)
  console.log(JSON.stringify({ ownerCookie, displayCookie: cookieFrom(redeemed), displayId: display.id,
    revisionId: revision.id, unusedRequest, invitation: invitation.code }))
} else if (mode === 'continuity') {
  const { ownerCookie, displayCookie, displayId, revisionId } = JSON.parse(process.env.HAKU_SMOKE_RESTORE_FIXTURE)
  const display = await expect(await request('/displays/' + displayId, 'GET', undefined, ownerCookie), 200)
  assert.equal(display.activeRevisionId, revisionId)
  const snapshot = await expect(await request('/runtime/snapshot?revisionId=' + revisionId, 'GET', undefined, displayCookie), 200)
  assert.equal(snapshot.revisionId, revisionId)
} else {
  assert.equal(mode, 'verify')
  const { ownerCookie, displayCookie, displayId, revisionId, unusedRequest, invitation } = JSON.parse(process.env.HAKU_SMOKE_RESTORE_FIXTURE)
  assert.equal((await request('/spaces', 'GET', undefined, ownerCookie)).status, 401)
  assert.equal((await request('/runtime/session', 'GET', undefined, displayCookie)).status, 410)
  // A restored request is long out of date: its screen stopped checking in before the backup was restored.
  assert.equal((await claim(unusedRequest)).status, 410)
  const oldInvite = await request('/auth/invitations/redeem', 'POST',
    { code: invitation, username: 'restored-editor', password: 'compose-only-editor-password' })
  assert.equal(oldInvite.status, 422)

  const cookie = await signIn()
  const owner = (path, method, input) => request(path, method, input, cookie)
  const path = '/displays/' + displayId
  const display = await expect(await owner(path), 200)
  assert.equal(display.name, fixtureName)
  assert.equal(display.activeRevisionId, revisionId)
  const newPairing = await claim(await approvedRequest(owner, displayId))
  assert.equal((await expect(newPairing, 201)).activeRevisionId, revisionId)
  const snapshot = await expect(await request('/runtime/snapshot?revisionId=' + revisionId, 'GET', undefined, cookieFrom(newPairing)), 200)
  assert.equal(snapshot.revisionId, revisionId)

  const { HAKU_SMOKE_PROVIDER_ID: integrationId, HAKU_SMOKE_RESOURCE_ID: resourceId, HAKU_SMOKE_PROVIDER_TOKEN: credential, HAKU_SMOKE_PROVIDER_ENDPOINT: endpoint } = process.env
  const integration = '/integrations/' + integrationId
  assert.equal((await expect(await owner(integration), 200)).status, 'disabled')
  const failed = await expect(await owner(integration + '/enabled', 'PUT', { enabled: true }), 409)
  assert.equal(failed.code, 'INTEGRATION_CREDENTIAL_REQUIRED')
  // The address went with the credential, since Home Assistant runs as an extension.
  const { kind, name } = await expect(await owner(integration), 200)
  assert.equal((await expect(await owner(integration, 'PUT', { name, kind, endpoint, credential }), 200)).status, 'disabled')
  assert.equal((await owner(integration + '/enabled', 'PUT', { enabled: true })).status, 200)
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await expect(await owner(integration), 200)).status === 'ready') break
    await sleep(150)
  }
  assert.equal((await expect(await owner(integration), 200)).status, 'ready')
  const catalog = await expect(await owner(integration + '/resources?limit=100'), 200)
  assert.ok(catalog.items.some(item => item.id === resourceId))
}

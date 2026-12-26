import assert from 'node:assert/strict'
import { v1StudioStreamSchema, v1StudioSubprotocol } from '@haku/contracts'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocket } from 'ws'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { studioClose, studioTabsPerSession, visibleTo } from '../src/v1/modules/studio/stream.ts'
import { auditNotices, integrationNotices, noticeStudio, noticeStudioValues } from '../src/v1/modules/studio/changes.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { displayCookieOf, pairDisplay, testScreen } from '../test-support/pairing.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-studio-stream-password'

test('Editors hear only their Spaces and never Owner-only topics', () => {
  const editor = { accountId: 'e', sessionId: 's', role: 'editor', spaceIds: new Set(['space-a']), displayIds: new Set(['display-a']) }
  const owner = { ...editor, accountId: 'o', role: 'owner' }
  assert.deepEqual(visibleTo(owner, { topic: 'activity', ids: ['x'], audience: 'owner' }), { topic: 'activity', ids: ['x'] })
  assert.equal(visibleTo(editor, { topic: 'activity', ids: ['display-a'], audience: 'owner' }), null)
  assert.equal(visibleTo(editor, { topic: 'screen', ids: ['display-a'] }), null)
  assert.equal(visibleTo(editor, { topic: 'displayRequests', ids: [] }), null)
  assert.deepEqual(visibleTo(editor, { topic: 'display', ids: ['display-a', 'display-b'] }), { topic: 'display', ids: ['display-a'] })
  assert.equal(visibleTo(editor, { topic: 'display', ids: ['display-b'] }), null)
  assert.deepEqual(visibleTo(editor, { topic: 'displays', ids: ['space-a'] }), { topic: 'displays', ids: ['space-a'] })
  assert.equal(visibleTo(editor, { topic: 'displays', ids: ['space-b'] }), null)
  assert.equal(visibleTo(editor, { topic: 'notifications', ids: [], audience: { accountId: 'o' } }), null)
  assert.deepEqual(visibleTo(editor, { topic: 'notifications', ids: [], audience: { accountId: 'e' } }), { topic: 'notifications', ids: [] })
  // Audited changes reach Activity, and the pages that show them.
  const topics = notices => notices.map(notice => notice.topic).sort()
  assert.deepEqual(topics(auditNotices('pairing.claim', ['d', 'p', 'r'])), ['activity', 'notifications', 'screen'])
  assert.deepEqual(topics(auditNotices('display.rename', ['d'])), ['activity', 'display'])
  assert.deepEqual(topics(auditNotices('display.request', ['r'])), ['activity', 'displayRequests', 'notifications'])
  assert.deepEqual(topics(auditNotices('resource.color', ['i', 'r'])), ['activity', 'integration', 'resources'])
  assert.deepEqual(topics(auditNotices('integration.write.enable', ['i'])), ['activity', 'integration', 'resources'])
  assert.deepEqual(topics(auditNotices('invitation.issue', ['v'])), ['activity', 'people'])
  assert.deepEqual(topics(auditNotices('membership.assign', ['s', 'a'])), ['activity', 'people'])
  assert.deepEqual(topics(auditNotices('space.rename', ['s'])), ['activity', 'space'])
  // A connection's state refreshes its pages and the pickers; a value report alone refreshes nothing.
  assert.deepEqual(topics(integrationNotices('i', { kind: 'state' })), ['integration', 'resources'])
  assert.deepEqual(integrationNotices('i', { kind: 'values', resourceIds: ['r'] }), [])
  // Connections are the Owner's; what Spaces pick from is everyone's.
  assert.equal(visibleTo(editor, { topic: 'integration', ids: ['i'] }), null)
  assert.deepEqual(visibleTo(editor, { topic: 'resources', ids: [] }), { topic: 'resources', ids: [] })
  assert.deepEqual(visibleTo(editor, { topic: 'space', ids: ['space-a', 'space-b'] }), { topic: 'space', ids: ['space-a'] })
  assert.equal(visibleTo(editor, { topic: 'people', ids: [] }), null)
})

test('the Studio stream tells each signed-in tab what changed, as it commits', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_studio_stream_${suffix}`
  const role = `haku_studio_stream_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool
  let app
  let lifecycle
  const sockets = []
  t.after(async () => {
    try {
      for (const socket of sockets) socket.terminate()
      await app?.close()
      await lifecycle?.close()
      await pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  pool.on('error', () => undefined)
  const code = opaqueToken()
  // The integration runtime isn't started: the test writes its reports by hand.
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), {})
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })

  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie, headers = {}) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}), ...headers } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookieOf = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookieOf(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const otherSpace = (await body('POST', '/spaces', { name: 'Private' }, 201)).id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editorCookie = cookieOf(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))
  const kitchen = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const study = await body('POST', '/spaces/' + otherSpace + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Study' }, 201)

  await app.listen({ port: 0, host: '127.0.0.1' })
  const { port } = app.server.address()
  const address = `ws://127.0.0.1:${port}/api/v1/studio/stream`
  function open(cookie, { protocols = [v1StudioSubprotocol], from = origin } = {}) {
    const socket = new WebSocket(address, protocols, { headers: { origin: from, ...(cookie ? { cookie } : {}) } })
    sockets.push(socket)
    const frames = []
    socket.on('message', data => frames.push(v1StudioStreamSchema.parse(JSON.parse(String(data)))))
    socket.on('error', () => undefined)
    return { socket, frames }
  }
  async function refused(cookie, options, status) {
    const { socket } = open(cookie, options)
    const [, response] = await once(socket, 'unexpected-response')
    assert.equal(response.statusCode, status)
  }
  const until = async (check, label) => {
    for (let index = 0; index < 250; index++) {
      if (check()) return
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.fail(label)
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 400))
  const changed = frames => frames.filter(frame => frame.type === 'changed').flatMap(frame => frame.topics)
  const heard = (frames, topic, id) => changed(frames).some(change => change.topic === topic && (!id || change.ids.length === 0 || change.ids.includes(id)))

  // Signed in, from Studio's origin, speaking the protocol.
  await refused(undefined, undefined, 401)
  await refused(ownerCookie, { from: 'https://evil.test' }, 403)
  await refused(ownerCookie, { protocols: ['haku.display.v1'] }, 426)

  const owner = open(ownerCookie)
  const editor = open(editorCookie)
  await Promise.all([once(owner.socket, 'open'), once(editor.socket, 'open')])
  assert.equal(owner.socket.protocol, v1StudioSubprotocol)
  await until(() => owner.frames.length && editor.frames.length, 'sync frames')
  assert.equal(owner.frames[0].type, 'sync')
  assert.equal(editor.frames[0].type, 'sync')
  assert.equal(owner.frames[0].seq, 1)

  // A screen asks to be added: the Owner's tray and add dialog hear it; the Editor hears nothing.
  const asked = await body('POST', '/display-requests', { screen: testScreen }, 201, '')
  await until(() => heard(owner.frames, 'displayRequests'), 'display request reaches the Owner')
  assert.ok(heard(owner.frames, 'notifications'))
  assert.ok(heard(owner.frames, 'activity', asked.id))

  // A rename reaches the Owner.
  const renamed = owner.frames.length
  await body('PATCH', '/displays/' + study.id, { name: 'Study A' })
  await until(() => heard(owner.frames.slice(renamed), 'display', study.id), 'the rename reaches the Owner')
  await settle()

  // Changes close together merge into one frame. They are announced directly: separate requests can take longer than the
  // stream's window on a busy machine, and then rightly arrive in two frames.
  const before = owner.frames.length
  for (const id of [study.id, kitchen.id, study.id]) noticeStudio(null, { topic: 'display', ids: [id] })
  await until(() => heard(owner.frames.slice(before), 'display', study.id), 'the changes reach the Owner')
  await settle()
  assert.deepEqual(owner.frames.slice(before).filter(frame => frame.type === 'changed').map(frame => frame.topics),
    [[{ topic: 'display', ids: [study.id, kitchen.id] }]])

  // Pairing a screen in the Editor's Space: the Owner hears the screen, the Editor its display and notification.
  const claimed = await pairDisplay(app, { origin, ownerCookie, displayId: kitchen.id })
  await until(() => heard(owner.frames, 'screen', kitchen.id) && heard(editor.frames, 'notifications', kitchen.id), 'pairing reaches both')
  assert.ok(heard(editor.frames, 'display', kitchen.id))
  assert.ok(!changed(editor.frames).some(change => ['activity', 'screen', 'displayRequests'].includes(change.topic)), JSON.stringify(editor.frames))
  // The Study is in a Space the Editor isn't in.
  assert.ok(!heard(editor.frames, 'display', study.id))

  // What the screen shows reaches the overview; the same report again doesn't.
  const kiosk = displayCookieOf(claimed)
  const report = { screen: testScreen, appVersion: 'test', revisionId: null, pageId: null }
  const mark = owner.frames.length
  await call('POST', '/runtime/presence', report, 204, kiosk)
  await until(() => heard(owner.frames.slice(mark), 'screen', kitchen.id), 'presence reaches the Owner')
  await settle()
  const mark2 = owner.frames.length
  await call('POST', '/runtime/presence', report, 204, kiosk)
  await settle()
  assert.ok(!heard(owner.frames.slice(mark2), 'screen'))

  // Marking notifications read clears the badge in the account's other tabs only.
  const second = open(ownerCookie)
  await once(second.socket, 'open')
  const editorMark = editor.frames.length
  await call('PUT', '/notifications/read', { readThrough: new Date().toISOString() }, 204)
  await until(() => heard(second.frames, 'notifications'), 'read reaches the other tab')
  await settle()
  assert.ok(!heard(editor.frames.slice(editorMark), 'notifications'))

  // A refused approval changes nothing, so nobody hears about it.
  const quiet = owner.frames.length
  await call('POST', '/display-requests/approve', { code: 'ZZZZZZ', target: { kind: 'existing', displayId: kitchen.id } }, 404)
  await settle()
  assert.equal(owner.frames.length, quiet)

  // An invitation reaches the Owner's People page; renaming the Editor's Space reaches both, another Space only the Owner.
  const peopleMark = owner.frames.length
  const editorPeople = editor.frames.length
  await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  await call('PATCH', '/spaces/' + spaceId, { name: 'Home' })
  await call('PATCH', '/spaces/' + otherSpace, { name: 'Den' })
  await until(() => heard(owner.frames.slice(peopleMark), 'people') && heard(owner.frames.slice(peopleMark), 'space', otherSpace)
    && heard(editor.frames.slice(editorPeople), 'space', spaceId), 'people and Spaces')
  await settle()
  assert.ok(!heard(editor.frames.slice(editorPeople), 'people'))
  assert.ok(!changed(editor.frames.slice(editorPeople)).some(change => change.topic === 'space' && change.ids.includes(otherSpace)))

  // Values: a tab gets the reports of the Spaces it watches, at most once a second per Space.
  const integration = randomUUID()
  const generation = randomUUID()
  // The serving role can't write connections directly; the database's owner can.
  const seedUrl = new URL(database)
  seedUrl.pathname = '/' + name
  const seed = new pg.Client({ connectionString: seedUrl.href })
  await seed.connect()
  await seed.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id, status, connection_generation, last_good_at)
    VALUES ($1, 'Fixture', 'extension', 'haku-runtime://haku.home-assistant', 'v1.fixture', $2, 'ready', $3, now())`, [integration, randomUUID(), generation])
  const { rows: [{ id: lamp }] } = await seed.query(`INSERT INTO haku_v1.resources (integration_id, external_key, label, capabilities)
    VALUES ($1, 'lamp', 'Lamp', ARRAY['light.power.v1']) RETURNING id`, [integration])
  await seed.end()
  const { observations } = lifecycle
  observations.begin(integration, generation)
  observations.setCatalog(integration, generation, [{ id: lamp, key: 'lamp', capabilities: ['light.power.v1'] }])
  observations.setConnected(integration, generation, true)
  let tick = 0
  const reportLamp = isOn => {
    tick++
    const { kept } = observations.record(integration, generation, [{ key: 'lamp', capability: 'light.power.v1', availability: 'ready',
      value: { isOn }, reportedAt: new Date(Date.now() + tick).toISOString() }])
    noticeStudioValues([...kept])
  }
  const valuesOf = frames => frames.filter(frame => frame.type === 'values')
  const watcher = open(ownerCookie)
  await until(() => watcher.frames.length, 'watcher sync')
  // Not watching yet: nothing.
  reportLamp(true)
  await settle()
  assert.equal(valuesOf(watcher.frames).length, 0)
  watcher.socket.send(JSON.stringify({ type: 'watch', spaceIds: [spaceId, randomUUID()] }))
  await settle()
  reportLamp(true)
  await until(() => valuesOf(watcher.frames).length === 1, 'first values frame')
  assert.deepEqual(valuesOf(watcher.frames)[0].resources, [{ id: lamp, availability: 'ready', values: { 'light.power.v1': { isOn: true } } }])
  assert.equal(valuesOf(watcher.frames)[0].spaceId, spaceId)
  // Three reports within a second come as one more frame, with the latest.
  const sentAt = Date.now()
  reportLamp(false); reportLamp(true); reportLamp(false)
  await until(() => valuesOf(watcher.frames).length === 2, 'coalesced values frame')
  assert.ok(Date.now() - sentAt >= 500, 'waited for the second to pass')
  assert.deepEqual(valuesOf(watcher.frames)[1].resources[0].values, { 'light.power.v1': { isOn: false } })
  // An Editor can't watch a Space they aren't in.
  const editorWatch = open(editorCookie)
  await until(() => editorWatch.frames.length, 'editor watcher sync')
  editorWatch.socket.send(JSON.stringify({ type: 'watch', spaceIds: [otherSpace] }))
  await settle()
  reportLamp(true)
  await settle()
  await new Promise(resolve => setTimeout(resolve, 1000))
  assert.equal(valuesOf(editorWatch.frames).length, 0)
  // Anything but a watch list ends the connection.
  editorWatch.socket.send('hello')
  const [refusedCode] = await once(editorWatch.socket, 'close')
  assert.equal(refusedCode, 1008)
  watcher.socket.close()
  await once(watcher.socket, 'close')

  // A ninth tab closes the session's oldest.
  const extra = []
  for (let index = 0; index < studioTabsPerSession - 1; index++) extra.push(open(ownerCookie))
  await Promise.all(extra.map(tab => once(tab.socket, 'open')))
  const [closeCode] = await once(owner.socket, 'close')
  assert.equal(closeCode, studioClose.replaced)
  assert.equal(second.socket.readyState, WebSocket.OPEN)

  // Losing a Space reaches the Editor at once, and signing out ends the session's connections.
  await call('DELETE', '/spaces/' + spaceId + '/members/' + (await body('GET', '/accounts')).items.find(account => account.role === 'editor').id, undefined, 204)
  await until(() => editor.frames.some(frame => frame.type === 'access'), 'access frame')
  await call('DELETE', '/auth/session', undefined, 204, editorCookie)
  const [editorClose] = await once(editor.socket, 'close')
  assert.equal(editorClose, studioClose.sessionEnded)
  assert.equal(editor.frames.at(-1).type, 'session.ended')
})

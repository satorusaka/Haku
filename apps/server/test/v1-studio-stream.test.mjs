import assert from 'node:assert/strict'
import { v1StudioStreamSchema, v1StudioSubprotocol } from '@haku/contracts'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocket } from 'ws'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { studioClose, studioTabsPerSession, visibleTo } from '../src/v1/modules/studio/stream.ts'
import { auditNotices, integrationNotices } from '../src/v1/modules/studio/changes.ts'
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
  const sockets = []
  t.after(async () => {
    try {
      for (const socket of sockets) socket.terminate()
      await app?.close()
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
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })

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

  // Changes merge into one frame per quiet spell.
  const before = owner.frames.length
  await Promise.all(['A', 'B', 'C'].map(letter => body('PATCH', '/displays/' + study.id, { name: 'Study ' + letter })))
  await until(() => heard(owner.frames.slice(before), 'display', study.id), 'renames reach the Owner')
  await settle()
  assert.equal(owner.frames.slice(before).filter(frame => frame.type === 'changed').length, 1)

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

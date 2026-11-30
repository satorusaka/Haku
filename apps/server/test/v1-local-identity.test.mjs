import assert from 'node:assert/strict'
import {
  generateGrid, v1CommandSchema, v1DisplayFrameMaxBytes, v1DisplayStreamSchema, v1DisplaySubprotocol,
  v1PairingPageSchema, v1RuleRunSchema, v1RuleSchema, v1RuntimeSnapshotSchema, v2WidgetPackageSchema,
} from '@haku/contracts'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { WebSocket, WebSocketServer } from 'ws'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { createContextIngress } from '../src/v1/modules/context/events.ts'
import { createContextEvaluator, evaluateNextContextEvent } from '../src/v1/modules/context/evaluation.ts'
import { hashPassword } from '../src/v1/modules/identity/password.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { applyResourceChanges, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/home-assistant-session.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { pruneExpiredAudit } from '../src/v1/modules/operations/audit.ts'
import { createCommandStore } from '../src/v1/modules/runtime/command-store.ts'
import { createRuntimeCommands } from '../src/v1/modules/runtime/commands.ts'
import { widgetPackageDigest } from '../src/v1/modules/widgets/catalog.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { collectV1Routes, verifyV1Authorization } from '../test-support/verify-v1-authorization.mjs'
import { fakeOidcIssuer } from '../test-support/fake-oidc.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-local-owner-password'
const testAdapterAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('v1 owner setup and local sessions enforce origin, scope and expiry', { skip: !database }, async (t) => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_sessions_${suffix}`
  const role = `haku_session_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${role}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const db = new URL(database)
  db.pathname = '/' + name
  const migration = await acquireV1Database(db.href, 'migrate', () => undefined)
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) }
  finally { await migration.close() }

  const serving = new URL(db)
  serving.username = role
  serving.password = rolePassword
  const pool = new pg.Pool({ connectionString: serving.href })
  const poolConnections = new Set()
  pool.on('connect', client => poolConnections.add(client))
  pool.on('remove', client => poolConnections.delete(client))
  const setupDb = new pg.Client({ connectionString: db.href })
  await setupDb.connect()
  const setupCode = opaqueToken()
  const cursorKey = randomBytes(32)
  const app = createV1App(() => true, false, { pool, origin, cursorKey, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600000 } })
  const expiredApp = createV1App(() => true, false, { pool, origin, cursorKey, setup: { digest: digestToken(setupCode), expiresAt: 1 } })
  const request = (method, path, { session, payload, requestOrigin = origin, server = app, remoteAddress } = {}) => server.inject({
    method, url: '/api/v1' + path, payload, remoteAddress,
    headers: { origin: requestOrigin, ...(session ? { cookie: session } : {}) },
  })
  const authCookie = response => response.headers['set-cookie'].split(';')[0]
  const bootstrapPayload = { username: 'HomeOwner', password, code: setupCode }
  try {
    assert.deepEqual((await request('GET', '/auth/state')).json(), { bootstrapRequired: true, oidcAvailable: false, account: null })
    assert.equal((await request('POST', '/auth/bootstrap', { payload: bootstrapPayload, requestOrigin: 'https://wrong.test' })).statusCode, 403)
    assert.equal((await request('POST', '/auth/bootstrap', { payload: bootstrapPayload, server: expiredApp })).statusCode, 403)
    const raced = await Promise.all([
      request('POST', '/auth/bootstrap', { payload: bootstrapPayload }),
      request('POST', '/auth/bootstrap', { payload: bootstrapPayload }),
    ])
    assert.deepEqual(raced.map(response => response.statusCode).sort(), [201, 409])
    const created = raced.find(response => response.statusCode === 201)
    assert.match(created.headers['set-cookie'], /HttpOnly/)
    assert.match(created.headers['set-cookie'], /Secure/)
    assert.match(created.headers['set-cookie'], /SameSite=Lax/)
    const owner = created.json()
    const firstSession = authCookie(created)
    assert.deepEqual((await request('GET', '/auth/state', { session: firstSession })).json().account, owner)
    assert.deepEqual((await request('GET', '/spaces', { session: firstSession })).json().items.map(space => space.name), ['Home'])
    const { rows: [stored] } = await setupDb.query('SELECT token_digest, password_hash FROM haku_v1.human_sessions JOIN haku_v1.accounts ON account_id = accounts.id')
    assert.deepEqual(stored.token_digest, digestToken(firstSession.slice('haku_session='.length)))
    assert.match(stored.password_hash, /^\$argon2id\$v=19\$/)
    assert.ok(!JSON.stringify(owner).includes(stored.password_hash))

    const mismatch = await request('POST', '/auth/session', { payload: { username: 'homeowner', password: 'wrong' } })
    const absent = await request('POST', '/auth/session', { payload: { username: 'absent', password: 'wrong' } })
    assert.equal(mismatch.statusCode, 401)
    assert.equal(mismatch.json().code, absent.json().code)
    const signedIn = await request('POST', '/auth/session', { session: firstSession, payload: { username: 'HOMEOWNER', password } })
    assert.equal(signedIn.statusCode, 200, signedIn.body)
    const ownerSession = authCookie(signedIn)
    assert.notEqual(ownerSession, firstSession)
    assert.equal((await request('GET', '/spaces', { session: firstSession })).statusCode, 401)
    const sessions = (await request('GET', '/auth/sessions', { session: ownerSession })).json()
    assert.equal(sessions.length, 1)
    assert.equal(sessions[0].current, true)

    const editorId = randomUUID()
    const office = randomUUID()
    await setupDb.query('INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, $2, $3, $4)',
      [editorId, 'Editor', 'editor', await hashPassword(password)])
    await setupDb.query("INSERT INTO haku_v1.spaces (id, name) VALUES ($1, 'Office')", [office])
    await setupDb.query('INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2)', [editorId, office])
    const editorLogin = await request('POST', '/auth/session', { payload: { username: 'Editor', password } })
    assert.equal(editorLogin.statusCode, 200, editorLogin.body)
    assert.equal(editorLogin.json().role, 'editor')
    const editorCookie = authCookie(editorLogin)
    assert.equal((await request('DELETE', '/auth/sessions/' + sessions[0].id, { session: editorCookie })).statusCode, 404)
    assert.deepEqual((await request('GET', '/spaces', { session: editorCookie })).json().items.map(space => space.name), ['Office'])
    const page = (await request('GET', '/spaces?limit=1', { session: ownerSession })).json()
    assert.equal(page.items.length, 1)
    assert.ok(page.nextCursor)
    const next = '/spaces?cursor=' + encodeURIComponent(page.nextCursor)
    assert.equal((await request('GET', next, { session: editorCookie })).statusCode, 400)
    assert.notEqual((await request('GET', next, { session: ownerSession })).json().items[0].id, page.items[0].id)

    await t.test('Editor invitations are scoped, revocable, expiring and single-use', async () => {
      const issue = async ids => {
        const response = await request('POST', '/invitations', { session: ownerSession, payload: { spaceIds: ids } })
        assert.equal(response.statusCode, 201, response.body)
        return response.json()
      }
      const redeem = (code, username = 'InvitedEditor', requestOrigin = origin) => request(
        'POST', '/auth/invitations/redeem', { payload: { code, username, password }, requestOrigin },
      )
      assert.equal((await request('POST', '/invitations', { session: editorCookie, payload: { spaceIds: [office] } })).statusCode, 403)
      assert.equal((await request('POST', '/invitations', { session: ownerSession, payload: { spaceIds: [office, office.toUpperCase()] } })).statusCode, 400)
      assert.equal((await request('POST', '/invitations', { session: ownerSession, payload: { spaceIds: [randomUUID()] } })).statusCode, 422)
      const revoked = await issue([office])
      const list = (query = '') => request('GET', '/invitations' + query, { session: ownerSession })
      assert.equal((await request('GET', '/invitations')).statusCode, 401)
      assert.equal((await request('GET', '/invitations', { session: editorCookie })).statusCode, 403)
      assert.deepEqual((await list()).json().items, [{ id: revoked.id, expiresAt: revoked.expiresAt, spaceIds: [office] }])
      assert.equal((await request('DELETE', '/invitations/' + revoked.id, { session: editorCookie })).statusCode, 403)
      assert.equal((await request('DELETE', '/invitations/' + revoked.id, { session: ownerSession })).statusCode, 204)
      assert.equal((await redeem(revoked.code)).statusCode, 422)
      assert.deepEqual((await list()).json().items, [])

      const expiring = await issue([office])
      await setupDb.query("UPDATE haku_v1.editor_invitations SET expires_at = now() - interval '1 second' WHERE id = $1", [expiring.id])
      assert.equal((await redeem(expiring.code)).statusCode, 422)
      assert.deepEqual((await list()).json().items, [])
      const retiring = randomUUID()
      await setupDb.query("INSERT INTO haku_v1.spaces (id, name) VALUES ($1, 'Retiring Space')", [retiring])
      const unavailable = await issue([office, retiring])
      await setupDb.query('UPDATE haku_v1.spaces SET archived = true WHERE id = $1', [retiring])
      assert.equal((await redeem(unavailable.code)).json().code, 'SPACE_UNAVAILABLE')
      assert.equal((await setupDb.query("SELECT count(*) FROM haku_v1.accounts WHERE username_key = 'invitededitor'")).rows[0].count, '0')

      const active = await issue([office])
      const firstPage = (await list('?limit=1')).json()
      assert.ok(firstPage.nextCursor)
      const secondPage = (await list('?cursor=' + encodeURIComponent(firstPage.nextCursor))).json()
      assert.deepEqual([...firstPage.items, ...secondPage.items].map(item => item.id).sort(), [unavailable.id, active.id].sort())
      assert.deepEqual([...firstPage.items, ...secondPage.items].find(item => item.id === unavailable.id).spaceIds,
        [office, retiring].sort())
      const { rows: [storedInvitation] } = await setupDb.query('SELECT token_digest FROM haku_v1.editor_invitations WHERE id = $1', [active.id])
      assert.deepEqual(storedInvitation.token_digest, digestToken(active.code))
      assert.equal((await redeem(active.code, 'Editor', 'https://other.test')).statusCode, 403)
      assert.equal((await redeem(active.code, 'Editor')).statusCode, 409)
      const racing = await Promise.all([redeem(active.code), redeem(active.code, 'SecondEditor')])
      assert.deepEqual(racing.map(response => response.statusCode).sort(), [201, 422])
      const invited = racing.find(response => response.statusCode === 201)
      assert.equal(invited.json().role, 'editor')
      assert.equal('spaceIds' in invited.json(), false)
      assert.deepEqual((await list()).json().items.map(item => item.id), [unavailable.id])
      assert.deepEqual((await request('GET', '/spaces', { session: authCookie(invited) })).json().items.map(space => space.name), ['Office'])
      assert.equal((await redeem(active.code)).statusCode, 422)
    })

    await t.test('Owner manages Spaces and memberships while Editors remain scoped', async () => {
      assert.equal((await request('GET', '/accounts', { session: editorCookie })).statusCode, 403)
      const accounts = (await request('GET', '/accounts?limit=1', { session: ownerSession })).json()
      assert.equal(accounts.items.length, 1)
      assert.ok(accounts.nextCursor)
      const reused = '/spaces?cursor=' + encodeURIComponent(accounts.nextCursor)
      assert.equal((await request('GET', reused, { session: ownerSession })).statusCode, 400)
      assert.equal((await request('DELETE', '/accounts/' + owner.id, { session: ownerSession })).statusCode, 409)

      const payload = { name: 'Study' }
      assert.equal((await request('POST', '/spaces', { session: editorCookie, payload })).statusCode, 403)
      const createdSpace = await request('POST', '/spaces', { session: ownerSession, payload })
      assert.equal(createdSpace.statusCode, 201, createdSpace.body)
      const space = createdSpace.json()
      assert.equal(space.isDefault, false)
      const path = '/spaces/' + space.id
      const memberships = path + '/members'
      const member = memberships + '/' + editorId
      assert.equal((await request('GET', memberships, { session: editorCookie })).statusCode, 403)
      assert.equal((await request('PUT', memberships + '/' + owner.id, { session: ownerSession })).statusCode, 409)
      assert.equal((await request('PUT', member, { session: ownerSession })).statusCode, 204)
      const { items: [assigned] } = (await request('GET', memberships, { session: ownerSession })).json()
      assert.ok(Number.isFinite(Date.parse(assigned.joinedAt)))
      assert.equal((await request('PUT', member, { session: ownerSession })).statusCode, 204)
      const household = (await request('GET', '/accounts', { session: ownerSession })).json().items
      assert.deepEqual(household.find(item => item.id === editorId).spaceIds, [office, space.id].sort())
      assert.deepEqual(household.find(item => item.id === owner.id).spaceIds, [])
      assert.ok(Number.isFinite(Date.parse(household.find(item => item.id === owner.id).lastSeenAt)))
      assert.deepEqual((await request('GET', memberships, { session: ownerSession })).json().items,
        [{ spaceId: space.id, userId: editorId, joinedAt: assigned.joinedAt }])
      const renamed = await request('PATCH', path, { session: ownerSession, payload: { name: 'Music Room' } })
      assert.equal(renamed.statusCode, 200)
      assert.equal(renamed.json().name, 'Music Room')
      assert.equal(renamed.json().isDefault, false)
      assert.ok((await request('GET', '/spaces', { session: editorCookie })).json().items.some(item => item.id === space.id))
      assert.equal((await request('DELETE', member, { session: ownerSession })).statusCode, 204)
      assert.ok((await request('GET', '/spaces', { session: editorCookie })).json().items.every(item => item.id !== space.id))
      const racing = await Promise.all([
        request('PUT', member, { session: ownerSession }),
        request('DELETE', path, { session: ownerSession }),
      ])
      assert.ok([204, 404].includes(racing[0].statusCode))
      assert.equal(racing[1].statusCode, 204)
      assert.equal((await request('GET', memberships, { session: ownerSession })).statusCode, 404)
      const afterArchive = (await request('GET', '/accounts', { session: ownerSession })).json().items.find(item => item.id === editorId)
      assert.deepEqual(afterArchive.spaceIds, [office])
      const home = (await request('GET', '/spaces', { session: ownerSession })).json().items.find(item => item.name === 'Home')
      assert.equal(home.isDefault, true)
      const homePath = '/spaces/' + home.id
      const renamedHome = await request('PATCH', homePath, { session: ownerSession, payload: { name: 'Home renamed' } })
      assert.equal(renamedHome.statusCode, 200)
      assert.equal(renamedHome.json().isDefault, true)
      const afterRename = (await request('GET', '/spaces', { session: ownerSession })).json().items.find(item => item.isDefault)
      assert.deepEqual(afterRename, { id: home.id, name: 'Home renamed', archived: false, isDefault: true })
      assert.equal((await request('DELETE', homePath, { session: ownerSession })).statusCode, 409)
      assert.equal((await request('PATCH', homePath, { session: ownerSession, payload: { name: home.name } })).statusCode, 200)
    })

    await t.test('display registration creates a Home draft and respects the Space boundary', async () => {
      const spaces = await request('GET', '/spaces', { session: ownerSession })
      const homeId = spaces.json().items.find(space => space.name === 'Home').id
      const officeDisplays = '/spaces/' + office + '/displays'
      const homeDisplays = '/spaces/' + homeId + '/displays'
      const add = (path, name, session = ownerSession) => request('POST', path, { session, payload: { name } })
      assert.equal((await add(officeDisplays, 'Denied display', editorCookie)).statusCode, 403)
      assert.equal((await request('GET', homeDisplays, { session: editorCookie })).statusCode, 404)
      const privateDisplay = (await add(homeDisplays, 'Private screen')).json()
      assert.equal((await request('GET', '/displays/' + privateDisplay.id, { session: editorCookie })).statusCode, 404)
      const created = await add(officeDisplays, 'Desk screen')
      assert.equal(created.statusCode, 201, created.body)
      const display = created.json()
      assert.equal(display.spaceId, office)
      assert.equal(display.activeRevisionId, null)
      const path = '/displays/' + display.id
      const draft = (await request('GET', path + '/draft', { session: editorCookie })).json()
      assert.equal(draft.version, 0)
      assert.deepEqual(draft.configuration.profiles, {}, "a new display waits for calibration")
      assert.equal(draft.activeRevisionId, null)
      assert.equal(draft.configuration.formatVersion, 1)
      assert.equal(draft.configuration.pages[0].name, 'Home')
      assert.equal(draft.configuration.homePageId, draft.configuration.pages[0].id)
      assert.deepEqual(draft.configuration.pageOrder, [draft.configuration.homePageId])

      await add(officeDisplays, 'Second screen')
      const page = (await request('GET', officeDisplays + '?limit=1', { session: editorCookie })).json()
      assert.equal(page.items.length, 1)
      assert.ok(page.nextCursor)
      assert.equal(page.items[0].profile, null)
      assert.equal(page.items[0].publishedAt, null)
      assert.equal(page.items[0].publishedControlCount, 0)
      const next = '?cursor=' + encodeURIComponent(page.nextCursor)
      assert.equal((await request('GET', officeDisplays + next, { session: ownerSession })).statusCode, 400)
      assert.notEqual((await request('GET', officeDisplays + next, { session: editorCookie })).json().items[0].id, page.items[0].id)
      assert.equal((await request('DELETE', '/spaces/' + office, { session: ownerSession })).json().code, 'SPACE_HAS_DISPLAYS')
      await assert.rejects(setupDb.query('UPDATE haku_v1.spaces SET archived = true WHERE id = $1', [office]),
        { code: '23503', constraint: 'active_display_requires_active_space' })
      assert.equal((await request('PATCH', path, { session: editorCookie, payload: { name: 'Denied rename' } })).statusCode, 403)
      const renamed = await request('PATCH', path, { session: ownerSession, payload: { name: 'Renamed screen' } })
      assert.equal(renamed.statusCode, 200)
      assert.equal(renamed.json().id, display.id)
      assert.equal(renamed.json().name, 'Renamed screen')
      assert.equal((await request('DELETE', path, { session: ownerSession })).statusCode, 204)
      assert.equal((await request('GET', path + '/draft', { session: ownerSession })).statusCode, 404)
      assert.equal((await setupDb.query('SELECT count(*) FROM haku_v1.display_drafts WHERE display_id = $1', [display.id])).rows[0].count, '1')
      assert.equal((await request('DELETE', '/spaces/' + office + '/members/' + editorId, { session: ownerSession })).statusCode, 204)
      assert.equal((await request('GET', officeDisplays, { session: editorCookie })).statusCode, 404)

      const room = (await request('POST', '/spaces', { session: ownerSession, payload: { name: 'Race room' } })).json()
      const [displayRace, spaceRace] = await Promise.all([
        add('/spaces/' + room.id + '/displays', 'Racing screen'),
        request('DELETE', '/spaces/' + room.id, { session: ownerSession }),
      ])
      assert.ok([[201, 409], [404, 204]].some(([a, b]) => displayRace.statusCode === a && spaceRace.statusCode === b))
    })

    await t.test('display pairing is single-use, display-scoped and replaceable without changing identity', async () => {
      const home = (await request('GET', '/spaces', { session: ownerSession })).json().items.find(space => space.name === 'Home')
      const register = '/spaces/' + home.id + '/displays'
      const primary = (await request('POST', register, { session: ownerSession, payload: { name: 'Kitchen screen' } })).json()
      const other = (await request('POST', register, { session: ownerSession, payload: { name: 'Other screen' } })).json()
      const path = '/displays/' + primary.id
      const pair = async () => {
        const result = await request('POST', path + '/pairing-links', { session: ownerSession })
        assert.equal(result.statusCode, 201, result.body)
        const link = result.json()
        assert.equal(link.launchUrl, origin + '/display/' + primary.id)
        assert.equal(new URL(link.pairingUrl).search, '')
        return new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair')
      }
      const redeem = (code, displayId = primary.id, requestOrigin = origin) =>
        request('POST', '/pairings/redeem', { payload: { displayId, code }, requestOrigin })
      const runtime = session => request('GET', '/runtime/session', { session })
      assert.equal((await runtime(ownerSession)).statusCode, 401)
      assert.equal((await request('POST', path + '/pairing-links', { session: editorCookie })).statusCode, 403)
      const expired = await pair()
      await setupDb.query("UPDATE haku_v1.display_pairing_links SET expires_at = now() - interval '1 second' WHERE display_id = $1", [primary.id])
      assert.equal((await redeem(expired)).statusCode, 403)
      const superseded = await pair()
      const code = await pair()
      assert.equal((await redeem(superseded)).statusCode, 403)
      assert.equal((await redeem(code, other.id)).statusCode, 403)
      assert.equal((await redeem(code, primary.id, 'https://wrong.test')).statusCode, 403)
      const { rows: [link] } = await setupDb.query('SELECT code_digest FROM haku_v1.display_pairing_links WHERE display_id = $1', [primary.id])
      assert.deepEqual(link.code_digest, digestToken(code))
      const racing = await Promise.all([redeem(code), redeem(code)])
      assert.deepEqual(racing.map(response => response.statusCode).sort(), [201, 403])
      const first = racing.find(response => response.statusCode === 201)
      const firstCookie = authCookie(first)
      const firstPairing = first.json().pairingId
      assert.match(firstCookie, /^haku_display=/)
      assert.match(first.headers['set-cookie'], /Secure/)
      assert.match(first.headers['set-cookie'], /HttpOnly/)
      const freshPairings = await request('GET', path + '/pairings', { session: ownerSession })
      assert.equal(freshPairings.statusCode, 200)
      const { items: [freshPairing] } = v1PairingPageSchema.parse(freshPairings.json())
      assert.equal(freshPairing.id, firstPairing)
      assert.equal(freshPairing.lastSeenAt, freshPairing.createdAt)
      assert.deepEqual((await runtime(firstCookie)).json(), { displayId: primary.id, pairingId: firstPairing, displayName: primary.name, activeRevisionId: null })
      assert.equal((await request('GET', path, { session: firstCookie })).statusCode, 401)
      assert.ok((await request('GET', path, { session: ownerSession })).json().lastSeenAt)
      const replacement = await pair()
      assert.equal((await runtime(firstCookie)).statusCode, 200)
      const second = await redeem(replacement)
      assert.equal(second.statusCode, 201, second.body)
      assert.notEqual(second.json().pairingId, firstPairing)
      const secondCookie = authCookie(second)
      assert.equal((await runtime(firstCookie)).statusCode, 410)
      assert.equal((await runtime(secondCookie)).json().displayId, primary.id)
      const listed = (await request('GET', path + '/pairings', { session: ownerSession })).json().items
      assert.equal(listed.length, 2)
      assert.equal(listed.filter(item => item.revokedAt === null).length, 1)
      assert.equal((await request('DELETE', '/displays/' + other.id + '/pairings/' + second.json().pairingId, { session: ownerSession })).statusCode, 404)
      assert.equal((await request('DELETE', path + '/pairings/' + second.json().pairingId, { session: ownerSession })).statusCode, 204)
      assert.equal((await runtime(secondCookie)).statusCode, 410)
      const third = await redeem(await pair())
      assert.equal(third.statusCode, 201, third.body)
      const outstanding = await pair()
      assert.equal((await request('DELETE', path, { session: ownerSession })).statusCode, 204)
      assert.equal((await runtime(authCookie(third))).statusCode, 410)
      assert.equal((await redeem(outstanding)).statusCode, 403)
      assert.equal((await setupDb.query('SELECT count(*) FROM haku_v1.display_pairing_links WHERE display_id = $1', [primary.id])).rows[0].count, '0')
    })

    await t.test('Editors publish immutable revisions only within their assigned Space', async () => {
      const space = await request('POST', '/spaces', { session: ownerSession, payload: { name: 'Publication room' } })
      assert.equal(space.statusCode, 201, space.body)
      const spacePath = '/spaces/' + space.json().id
      assert.equal((await request('PUT', spacePath + '/members/' + editorId, { session: ownerSession })).statusCode, 204)
      const register = async (path, name) => {
        const response = await request('POST', path + '/displays', { session: ownerSession, payload: { screen: { widthCssPx: 800, heightCssPx: 480 }, name } })
        assert.equal(response.statusCode, 201, response.body)
        return response.json()
      }
      const home = (await request('GET', '/spaces', { session: ownerSession })).json().items.find(item => item.name === 'Home')
      const display = await register(spacePath, 'Shared dashboard')
      const privateDisplay = await register('/spaces/' + home.id, 'Private dashboard')
      const path = '/displays/' + display.id
      const privatePath = '/displays/' + privateDisplay.id
      const save = (expectedVersion, configuration, target = path) =>
        request('PUT', target + '/draft', { session: editorCookie, payload: { expectedVersion, configuration } })
      const publish = (expectedVersion, expectedRevisionId, target = path) =>
        request('POST', target + '/publications', { session: editorCookie, payload: { expectedVersion, expectedRevisionId } })
      const original = (await request('GET', path + '/draft', { session: editorCookie })).json().configuration
      const renamed = name => ({ ...original, pages: [{ ...original.pages[0], name }] })
      assert.equal((await save(0, { ...original, surprise: true })).statusCode, 400)
      assert.equal((await save(0, original, privatePath)).statusCode, 404)
      assert.equal((await publish(0, null, privatePath)).statusCode, 404)
      const writers = await Promise.all([save(0, renamed('Kitchen')), save(0, renamed('Office'))])
      assert.deepEqual(writers.map(response => response.statusCode).sort(), [200, 409])
      const draft = writers.find(response => response.statusCode === 200).json()
      assert.equal(draft.version, 1)
      assert.equal((await publish(0, null)).json().code, 'DRAFT_CHANGED')
      const publishers = await Promise.all([publish(1, null), publish(1, null)])
      assert.deepEqual(publishers.map(response => response.statusCode).sort(), [201, 409])
      const revision = publishers.find(response => response.statusCode === 201).json()
      const conflict = publishers.find(response => response.statusCode === 409).json()
      assert.deepEqual(revision.configuration, draft.configuration)
      assert.equal(conflict.code, 'REVISION_CHANGED')
      assert.equal(conflict.currentRevisionId, revision.id)

      const link = await request('POST', path + '/pairing-links', { session: ownerSession })
      const code = new URLSearchParams(new URL(link.json().pairingUrl).hash.slice(1)).get('pair')
      const device = await request('POST', '/pairings/redeem', { payload: { displayId: display.id, code } })
      assert.equal(device.statusCode, 201, device.body)
      const deviceCookie = authCookie(device)
      assert.equal((await request('GET', '/owner/audit', { session: deviceCookie })).statusCode, 401)
      const activeRevision = async () => (await request('GET', '/runtime/session', { session: deviceCookie })).json().activeRevisionId
      assert.equal(await activeRevision(), revision.id)
      assert.equal((await request('GET', path + '/publications', { session: deviceCookie })).statusCode, 401)

      const withWidget = structuredClone(draft.configuration)
      const widgetId = randomUUID()
      withWidget.pages[0].widgets.push({ id: widgetId, definitionId: randomUUID(), bindings: {}, settings: {} })
      withWidget.pages[0].layouts.landscape.placements.push({ instanceId: widgetId, col: 0, row: 0, cols: 1, rows: 1 })
      const incomplete = structuredClone(withWidget)
      incomplete.homePageId = null
      incomplete.pages[0].layouts.landscape.placements[0].col = 39
      assert.equal((await save(1, incomplete)).statusCode, 200)
      const invalid = await publish(2, revision.id)
      assert.equal(invalid.statusCode, 422)
      assert.deepEqual(invalid.json().issues.map(issue => [issue.code, issue.path]), [
        ['INVALID_HOME', '/configuration/homePageId'],
        ['OUT_OF_BOUNDS', '/configuration/pages/0/layouts/landscape/placements/0'],
      ])
      assert.equal((await save(2, withWidget)).statusCode, 200)
      const missingCatalog = await publish(3, revision.id)
      assert.equal(missingCatalog.statusCode, 422)
      assert.equal(missingCatalog.json().issues[0].code, 'WIDGET_UNAVAILABLE')
      assert.equal(await activeRevision(), revision.id)
      const historyPath = path + '/publications'
      const list = (await request('GET', historyPath, { session: editorCookie })).json()
      assert.deepEqual(list, { items: [{ id: revision.id, displayId: display.id, publishedAt: revision.publishedAt }], nextCursor: null })
      assert.equal((await request('GET', privatePath + '/publications', { session: editorCookie })).statusCode, 404)
      assert.equal((await request('GET', privatePath + '/publications/' + revision.id, { session: ownerSession })).statusCode, 404)
      await assert.rejects(setupDb.query('UPDATE haku_v1.displays SET active_revision_id = $1 WHERE id = $2', [revision.id, privateDisplay.id]),
        { constraint: 'active_revision_belongs_to_display' })
      await assert.rejects(pool.query('UPDATE haku_v1.display_revisions SET document = $1 WHERE display_id = $2', [{}, display.id]), { code: '42501' })
      await assert.rejects(pool.query('DELETE FROM haku_v1.display_revisions WHERE display_id = $1', [display.id]), { code: '42501' })

      assert.equal((await save(3, renamed('Second revision'))).statusCode, 200)
      const second = await publish(4, revision.id)
      assert.equal(second.statusCode, 201, second.body)
      assert.equal(await activeRevision(), second.json().id)
      assert.deepEqual((await request('GET', historyPath + '/' + revision.id, { session: editorCookie })).json(), revision)
      const firstPage = (await request('GET', historyPath + '?limit=1', { session: editorCookie })).json()
      assert.equal(firstPage.items.length, 1)
      assert.ok(firstPage.nextCursor)
      const nextPage = (await request('GET', historyPath + '?limit=1&cursor=' + firstPage.nextCursor, { session: editorCookie })).json()
      assert.deepEqual(new Set([firstPage.items[0].id, nextPage.items[0].id]), new Set([revision.id, second.json().id]))
      assert.equal(nextPage.nextCursor, null)
    })

    await t.test('Editors see every enabled resource server-wide and only the Owner disables one', async () => {
      const addSpace = async name => {
        const response = await request('POST', '/spaces', { session: ownerSession, payload: { name } })
        assert.equal(response.statusCode, 201, response.body)
        return response.json()
      }
      const space = await addSpace('Resource room')
      const other = await addSpace('Unassigned room')
      const spacePath = '/spaces/' + space.id
      const available = spacePath + '/resources'
      const otherList = '/spaces/' + other.id + '/resources'
      const member = spacePath + '/members/' + editorId
      assert.equal((await request('PUT', member, { session: ownerSession })).statusCode, 204)
      const cipher = integrationCredentialCipher(randomBytes(32))
      const integration = await inV1Transaction(pool, db => registerIntegration(db, cipher, {
        name: 'Fixture adapter', kind: 'external', endpoint: 'wss://adapter.test/ws', credential: 'test-only-provider-key',
      }))
      const { generation } = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, integration.id))
      const sensor = { key: 'temperature', label: 'Temperature', capabilities: ['sensor.number.v1'] }
      const light = { key: 'power', label: 'Light', capabilities: ['light.power.v1'] }
      assert.equal(await inV1Transaction(pool, db => replaceResourceCatalog(db, integration.id, generation, 1, [sensor, light])), true)
      const catalogPath = '/integrations/' + integration.id + '/resources'
      const catalog = await request('GET', catalogPath, { session: ownerSession })
      assert.equal(catalog.statusCode, 200, catalog.body)
      const resource = catalog.json().items.find(item => item.label === sensor.label)
      assert.deepEqual(resource, {
        id: resource.id, integrationId: integration.id, label: sensor.label, capabilities: sensor.capabilities,
        availability: 'unavailable', allowDeviceControl: false, enabled: true, disabledAt: null, publishedWidgetCount: 0,
      })
      const summary = { id: resource.id, integrationId: integration.id, label: sensor.label, capabilities: sensor.capabilities,
        availability: 'unavailable', allowDeviceControl: false, integrationName: 'Fixture adapter' }
      assert.equal((await request('GET', catalogPath, { session: editorCookie })).statusCode, 403)
      assert.equal((await request('GET', otherList, { session: editorCookie })).statusCode, 404)
      const list = async (query = '') => { const r = await request('GET', available + query, { session: editorCookie }); assert.equal(r.statusCode, 200, r.body); return r.json().items
        .filter(item => item.integrationId === integration.id) }
      assert.deepEqual((await list()).map(item => item.label).sort(), ['Light', 'Temperature'])
      assert.deepEqual(await list('?capability=sensor.number.v1'), [summary])
      assert.deepEqual(await list('?q=temp'), [summary])
      assert.deepEqual(await list('?q=fixture%20ad&capability=light.power.v1'), [(await list()).find(item => item.label === 'Light')])
      assert.deepEqual(await list('?q=%25'), [])
      // The Owner sees the same resources from any Space.
      assert.equal((await request('GET', otherList, { session: ownerSession })).json().items
        .filter(item => item.integrationId === integration.id).length, 2)

      const toggle = (enabled, session = ownerSession, path = catalogPath + '/' + resource.id + '/enabled', requestOrigin) =>
        request('PUT', path, { session, payload: { enabled }, requestOrigin })
      assert.equal((await toggle(false, editorCookie)).statusCode, 403)
      assert.equal((await toggle(false, ownerSession, undefined, 'https://wrong.test')).statusCode, 403)
      assert.equal((await toggle(false, ownerSession, catalogPath + '/' + randomUUID() + '/enabled')).statusCode, 404)
      const enablementId = async () => (await setupDb.query('SELECT enablement_id FROM haku_v1.resources WHERE id = $1', [resource.id])).rows[0].enablement_id
      const firstEnablement = await enablementId()
      const disabled = await toggle(false)
      assert.equal(disabled.statusCode, 200, disabled.body)
      assert.deepEqual(disabled.json(), { id: resource.id, enabled: false })
      assert.equal(await enablementId(), null)
      assert.deepEqual(await list('?capability=sensor.number.v1'), [])
      const disabledEntry = (await request('GET', catalogPath, { session: ownerSession })).json().items.find(item => item.id === resource.id)
      assert.equal(disabledEntry.enabled, false)
      assert.ok(Number.isFinite(Date.parse(disabledEntry.disabledAt)))
      assert.equal((await toggle(false)).statusCode, 200)
      const audits = async () => (await setupDb.query(
        "SELECT action FROM haku_v1.audit_history WHERE action LIKE 'resource.%able' AND $1 = ANY(target_ids) ORDER BY sequence", [resource.id],
      )).rows.map(row => row.action)
      assert.deepEqual(await audits(), ['resource.disable'])
      assert.equal((await toggle(true)).statusCode, 200)
      assert.notEqual(await enablementId(), firstEnablement)
      assert.deepEqual(await audits(), ['resource.disable', 'resource.enable'])
      assert.deepEqual(await list('?capability=sensor.number.v1'), [summary])

      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 2, {
        upserts: [], retiredKeys: [sensor.key],
      })), true)
      assert.deepEqual(await list('?capability=sensor.number.v1'), [])
      assert.equal((await toggle(false)).statusCode, 409)
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 3, {
        upserts: [sensor], retiredKeys: [],
      })), true)
      const [rediscovered] = await list('?capability=sensor.number.v1')
      assert.equal(rediscovered.label, sensor.label)
      const firstPage = (await request('GET', catalogPath + '?limit=1', { session: ownerSession })).json()
      assert.ok(firstPage.nextCursor)
      assert.equal((await request('GET', available + '?cursor=' + firstPage.nextCursor, { session: ownerSession })).statusCode, 400)
      const filteredPage = (await request('GET', available + '?limit=1&q=a', { session: ownerSession })).json()
      if (filteredPage.nextCursor) {
        assert.equal((await request('GET', available + '?limit=1&cursor=' + filteredPage.nextCursor, { session: ownerSession })).statusCode, 400)
      }

      assert.equal((await request('DELETE', member, { session: ownerSession })).statusCode, 204)
      assert.equal((await request('GET', available, { session: editorCookie })).statusCode, 404)
      assert.equal((await request('DELETE', spacePath, { session: ownerSession })).statusCode, 204)
      assert.equal((await request('GET', available, { session: ownerSession })).statusCode, 404)
    })

    await t.test('the Owner enrolls an external integration and its catalog survives disable, reconnect and restart', {
      skip: !testAdapterAddress, timeout: 10000,
    }, async t => {
      const hostname = 'external-fixture.test'
      const credential = 'disposable-enrollment-key'
      const rotatedCredential = 'disposable-rotated-key'
      const concurrentCredentials = new Set(['disposable-competing-key-a', 'disposable-competing-key-b'])
      const acceptedCredentials = new Set([credential, rotatedCredential, ...concurrentCredentials])
      const providerInstanceId = randomUUID()
      let announcedProviderId = providerInstanceId
      const pendingProbes = []
      const sensor = { key: 'temperature', label: 'Indoor temperature', capabilities: ['sensor.number.v1'] }
      const peer = new WebSocketServer({ host: testAdapterAddress, port: 0,
        verifyClient: ({ req }, done) => done(acceptedCredentials.has(req.headers.authorization?.slice(7)), 401) })
      t.after(async () => {
        for (const socket of peer.clients) socket.terminate()
        await new Promise(resolve => peer.close(resolve))
      })
      await once(peer, 'listening')
      const active = new Map()
      peer.on('connection', (socket, incoming) => {
        socket.once('message', data => {
          const { generation, integrationId, type } = JSON.parse(data.toString())
          assert.equal(type, 'hello')
          const snapshotId = randomUUID()
          let seq = 0
          const send = body => socket.send(JSON.stringify({ ...body, v: 1, generation, seq: ++seq }))
          const token = incoming.headers.authorization.slice(7)
          active.set(integrationId, { generation, send, socket, token })
          socket.once('close', () => {
            if (active.get(integrationId)?.socket === socket) active.delete(integrationId)
          })
          const announce = () => {
            send({ type: 'ready', major: 1, adapterName: 'Fixture sensor', adapterVersion: '1.0', providerInstanceId: announcedProviderId,
              capabilities: sensor.capabilities })
            const observedSensor = announcedProviderId === providerInstanceId ? sensor : { ...sensor, label: 'Replacement provider' }
            send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: [observedSensor] })
            send({ type: 'observations', observations: [{
              key: sensor.key, capability: 'sensor.number.v1', reportedAt: '2026-01-01T00:00:00Z',
              availability: 'ready', value: { value: 21.5, unit: '°C' },
            }] })
            send({ type: 'baseline.end', snapshotId })
          }
          if (concurrentCredentials.has(token)) {
            pendingProbes.push(announce)
            if (pendingProbes.length !== 2) return
            concurrentCredentials.clear()
            for (const queued of pendingProbes) queued()
          } else {
            announce()
          }
        })
      })
      const fixtureKey = randomBytes(32)
      const options = { privateDockerHosts: new Set([hostname]), lookupAll: async name => {
        if (name !== hostname) throw new Error('Unknown fixture hostname')
        return [{ address: testAdapterAddress, family: 4 }]
      } }
      let eventClock = 0
      const ingest = createContextIngress(pool, () => eventClock)
      let lifecycle = createIntegrationLifecycle(pool, fixtureKey, options, undefined, ingest)
      let server = createV1App(() => true, false, { pool, origin, cursorKey, integrations: lifecycle })
      try {
        const endpoint = 'ws://' + hostname + ':' + peer.address().port
        const config = { name: 'Household sensor', kind: 'external', credential, endpoint }
        const integrations = '/integrations'
        const owner = (method, path, payload) => request(method, path, { server, session: ownerSession, payload })
        const count = async () => (await setupDb.query('SELECT count(*)::int AS count FROM haku_v1.integrations')).rows[0].count
        const before = await count()
        assert.equal((await request('POST', integrations + '/test', { server, session: editorCookie, payload: config })).statusCode, 403)
        const tested = await owner('POST', integrations + '/test', config)
        assert.equal(tested.statusCode, 200, tested.body)
        assert.deepEqual(tested.json(), { result: 'ready', capabilities: sensor.capabilities })
        assert.equal(await count(), before)
        const wrong = { ...config, credential: 'wrong fixture credential' }
        assert.deepEqual((await owner('POST', integrations + '/test', wrong)).json(), { result: 'invalidCredentials', capabilities: [] })
        assert.equal((await owner('POST', integrations, wrong)).statusCode, 422)
        assert.equal(await count(), before)
        const added = await owner('POST', integrations, config)
        assert.equal(added.statusCode, 201, added.body)
        const integration = added.json()
        assert.deepEqual(Object.keys(integration).sort(), ['allowDeviceControl', 'enabled', 'extensionId', 'id', 'kind', 'lastGoodAt', 'name', 'status'])
        // ADR-025: writable connections start with device control on, and the create records the same audit as turning it on.
        assert.equal(integration.allowDeviceControl, true)
        assert.deepEqual((await setupDb.query(
          'SELECT action FROM haku_v1.audit_history WHERE $1 = ANY(target_ids) ORDER BY sequence', [integration.id],
        )).rows.map(row => row.action), ['integration.create', 'integration.write.enable'])
        assert.equal((await owner('POST', integrations + '/test', { ...config, allowDeviceControl: true })).statusCode, 400)
        await assert.rejects(pool.query('UPDATE haku_v1.integrations SET provider_instance_id = $1 WHERE id = $2',
          [randomUUID(), integration.id]), { code: '42501' })
        const path = integrations + '/' + integration.id
        const ready = async (previousGeneration = null) => {
          for (let tick = 0; tick < 100; tick++) {
            const report = (await owner('GET', path)).json()
            const connection = active.get(integration.id)
            if (report.status === 'ready' && connection && connection.generation !== previousGeneration) return connection
            await sleep(20)
          }
          assert.fail('Integration did not reach a new baseline.')
        }
        const first = await ready()
        const resources = async () => (await owner('GET', path + '/resources')).json().items
        const [resource] = await resources()
        assert.equal(resource.label, sensor.label)
        assert.equal(resource.availability, 'ready')
        first.send({ type: 'resources.changed', upserts: [{ ...sensor, label: 'Updated temperature' }], retiredKeys: [] })
        for (let tick = 0; tick < 100 && (await resources())[0].label === sensor.label; tick++) await sleep(10)
        assert.equal((await resources())[0].label, 'Updated temperature')
        const report = (await owner('GET', path)).json()
        assert.ok(report.lastGoodAt)
        assert.ok(!JSON.stringify(report).includes(credential))
        assert.ok(!JSON.stringify(report).includes(endpoint))

        const eventSpace = (await owner('POST', '/spaces', { name: 'Sensor events Space' })).json()
        const eventSpacePath = '/spaces/' + eventSpace.id
        const eventDisplay = (await owner('POST', eventSpacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Sensor events' })).json()
        const eventDisplayPath = '/displays/' + eventDisplay.id
        const eventDraft = (await owner('GET', eventDisplayPath + '/draft')).json().configuration
        assert.equal((await owner('POST', eventDisplayPath + '/publications', { expectedVersion: 0, expectedRevisionId: null })).statusCode, 201)
        const rule = (await owner('POST', eventDisplayPath + '/context-rules', {
          name: 'Temperature alert', resourceId: resource.id, capability: 'sensor.number.v1', eventName: 'changed',
          predicate: { field: 'value', comparison: 'gt', value: 20 }, targetPageId: eventDraft.homePageId, priority: 0, holdSeconds: 20,
        })).json()
        const toggle = (expectedVersion, enabled) => owner('PUT', '/context-rules/' + rule.id + '/enabled', { expectedVersion, enabled })
        assert.equal((await toggle(1, true)).statusCode, 200)
        const eventRows = async () => (await setupDb.query(`
          SELECT event.provider_event_id AS id, event.generation, event.value, job.rule_id, job.rule_version, job.activation_id
          FROM haku_v1.context_events AS event JOIN haku_v1.context_event_jobs AS job ON job.event_id = event.id
          WHERE event.integration_id = $1 ORDER BY event.received_at, event.id
        `, [integration.id])).rows
        const received = async expected => {
          for (let tick = 0; tick < 150; tick++) {
            const rows = await eventRows()
            if (rows.length >= expected) {
              assert.equal(rows.length, expected)
              return rows
            }
            await sleep(10)
          }
          assert.fail('Context input was not persisted.')
        }
        const event = (overrides = {}) => ({
          type: 'event', eventId: randomUUID(), key: sensor.key, capability: 'sensor.number.v1', name: 'changed',
          occurredAt: new Date().toISOString(), value: { value: 22.5, unit: '°C' }, ...overrides,
        })
        const originalEvent = event()
        first.send(originalEvent)
        first.send(originalEvent)
        first.send(event({ occurredAt: new Date(Date.now() - 60000).toISOString() }))
        first.send(event({ occurredAt: new Date(Date.now() + 60000).toISOString() }))
        const check = event()
        first.send(check)
        const initialEvents = await received(2)
        assert.deepEqual(initialEvents.map(item => item.id), [originalEvent.eventId, check.eventId])
        assert.ok(initialEvents.every(item => item.rule_id === rule.id && item.rule_version === 2))

        const disabled = await owner('PUT', path + '/enabled', { enabled: false })
        assert.equal(disabled.statusCode, 200, disabled.body)
        assert.equal(disabled.json().status, 'disabled')
        assert.equal((await resources())[0].availability, 'unavailable')
        assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, first.generation, 999, {
          upserts: [], retiredKeys: [sensor.key],
        })), false)
        assert.equal((await resources())[0].id, resource.id)
        assert.equal((await owner('PUT', path + '/enabled', { enabled: true })).statusCode, 200)
        const second = await ready(first.generation)
        assert.equal((await resources())[0].id, resource.id)
        assert.equal((await eventRows()).length, 2)
        assert.equal((await toggle(2, false)).json().version, 3)
        assert.equal((await toggle(3, true)).json().version, 4)
        eventClock += 1000
        await ingest(integration.id, { ...event(), v: 1, seq: 1, generation: first.generation })
        second.send(originalEvent)
        const later = event()
        // Exercise concurrent duplicate ingress for the same provider and event ID.
        await Promise.all([1, 2].map(seq => ingest(integration.id, { ...later, v: 1, seq, generation: second.generation })))
        const last = (await received(3)).at(-1)
        assert.equal(last.id, later.eventId)
        assert.equal(last.rule_version, 4)
        assert.notEqual(last.activation_id, initialEvents[0].activation_id)
        second.socket.terminate()
        const retried = await ready(second.generation)
        assert.equal((await resources())[0].id, resource.id)

        const credentialPath = path + '/credential'
        assert.equal((await request('PUT', credentialPath, { server, session: editorCookie, payload: { credential: rotatedCredential } })).statusCode, 403)
        assert.equal((await owner('PUT', credentialPath, { credential: wrong.credential })).statusCode, 422)
        const replacementId = randomUUID()
        announcedProviderId = replacementId
        const different = await owner('PUT', credentialPath, { credential: rotatedCredential })
        assert.equal(different.statusCode, 409, different.body)
        assert.equal(different.json().code, 'PROVIDER_CHANGED')
        assert.equal(active.get(integration.id).generation, retried.generation)
        announcedProviderId = providerInstanceId
        assert.equal((await owner('PUT', credentialPath, { credential: rotatedCredential })).statusCode, 200)
        const rotated = await ready(retried.generation)
        assert.equal(rotated.token, rotatedCredential)
        assert.equal((await resources())[0].id, resource.id)
        assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, retried.generation, 999, {
          upserts: [], retiredKeys: [sensor.key],
        })), false)

        const competing = await Promise.all([...concurrentCredentials].map(candidate =>
          owner('PUT', credentialPath, { credential: candidate })))
        assert.deepEqual(competing.map(response => response.statusCode).sort(), [200, 409])
        assert.equal(competing.find(response => response.statusCode === 409).json().code, 'INTEGRATION_CHANGED')
        const competed = await ready(rotated.generation)
        assert.notEqual(competed.token, rotatedCredential)
        assert.equal((await owner('PUT', path, { ...config, name: 'Renamed sensor', credential: competed.token })).json().name, 'Renamed sensor')
        const renamed = await ready(competed.generation)

        announcedProviderId = replacementId
        assert.equal((await owner('POST', path + '/reconnect')).statusCode, 202)
        for (let tick = 0; tick < 100 && (await owner('GET', path)).json().status !== 'incompatible'; tick++) await sleep(10)
        assert.equal((await owner('GET', path)).json().status, 'incompatible')
        assert.deepEqual((await resources())[0], { ...resource, availability: 'stale' })
        announcedProviderId = providerInstanceId
        assert.equal((await owner('POST', path + '/reconnect')).statusCode, 202)
        const restored = await ready(renamed.generation)

        await lifecycle.close()
        await server.close()
        lifecycle = createIntegrationLifecycle(pool, fixtureKey, options, undefined, ingest)
        server = createV1App(() => true, false, { pool, origin, cursorKey, integrations: lifecycle })
        await lifecycle.start()
        await ready(restored.generation)
        assert.equal((await resources())[0].id, resource.id)
        assert.ok((await owner('GET', integrations)).json().items.some(item => item.id === integration.id && item.enabled))
      } finally {
        await lifecycle.close()
        await server.close()
      }
    })

    await t.test('Home Assistant enrollment and reports are scoped to the authenticated account and registered lights', {
      skip: !testAdapterAddress, timeout: 30000,
    }, async t => {
      const fixture = await fakeHomeAssistant(t, testAdapterAddress)
      const waitFor = async (poll, attempts = 150) => {
        for (let tick = 0; tick < attempts; tick++) {
          const result = await poll()
          if (result) return result
          await sleep(15)
        }
        assert.fail('Home Assistant fixture did not reach its expected state.')
      }
      const updates = []
      t.mock.timers.enable({ apis: ['setInterval'] })
      const direct = await connectHomeAssistant({
        endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID(),
      }, async update => { updates.push(update) })
      try {
        await waitFor(() => updates.some(update => update.type === 'baseline.end'))
        assert.deepEqual(updates[1].resources, [{
          key: fixture.registryId, label: 'Fixture front light', capabilities: ['light.power.v1'],
        }])
        assert.equal(updates[2].baseline, true)
        assert.deepEqual(updates[2].observations[0].value, { isOn: false })
        const first = fixture.states[0]
        fixture.stateChange(fixture.entityId, { ...first, last_updated: '2026-01-01T01:02:03.000003+00:00', state: 'on' })
        const live = await waitFor(() => updates.find(update => update.type === 'observations' && !update.baseline))
        assert.deepEqual(live.observations[0].value, { isOn: true })
        const count = updates.length
        fixture.stateChange(fixture.entityId, { ...first, last_updated: '2026-01-01T01:02:03.000002+00:00', state: 'off' })
        fixture.stateChange(fixture.entityId, { ...first, last_updated: '2026-01-01T01:02:03.000004+00:00', state: 'unavailable' })
        await waitFor(() => updates.length > count)
        assert.equal(updates.length, count + 1)
        assert.deepEqual(updates.at(-1).observations[0], {
          key: fixture.registryId, capability: 'light.power.v1', reportedAt: '2026-01-01T01:02:03.000004Z',
          availability: 'unavailable', value: null,
        })
        fixture.states = [{ ...first, last_updated: '2026-01-01T01:02:03.000004Z', state: 'unavailable' }]
        t.mock.timers.tick(20000)
        await waitFor(() => updates.length > count + 1)
        assert.deepEqual(updates.at(-1).observations[0], updates.at(-2).observations[0])
        fixture.states = [first]
      } finally {
        direct.close()
        assert.equal(await direct.closed, 'stopped')
        t.mock.timers.reset()
      }

      const lifecycle = createIntegrationLifecycle(pool, randomBytes(32), undefined, undefined, createContextIngress(pool))
      const commands = createRuntimeCommands(pool, lifecycle, () => assert.fail('Display command worker failed.'))
      const context = createContextEvaluator(pool, () => assert.fail('Context worker failed.'))
      const server = createV1App(() => true, false, {
        pool, origin, cursorKey, integrations: lifecycle, commands, context, serverVersion: 'v1.0.0-test',
      })
      const registered = collectV1Routes(server)
      try {
        await commands.start()
        const owner = (method, path, payload) => request(method, path, { server, session: ownerSession, payload })
        const configuration = { name: 'Fixture HA', kind: 'home-assistant', endpoint: fixture.origin, credential: fixture.credential }
        const denied = await owner('POST', '/integrations/test', { ...configuration, credential: 'bad fixture key' })
        assert.deepEqual(denied.json(), { result: 'invalidCredentials', capabilities: [] })
        const enrolled = await owner('POST', '/integrations', configuration)
        assert.equal(enrolled.statusCode, 201, enrolled.body)
        const path = '/integrations/' + enrolled.json().id
        const available = async state => waitFor(async () => (await owner('GET', path)).json().status === state)
        await available('ready')
        const diagnosticsPath = '/owner/diagnostics'
        const diagnostics = async () => {
          const response = await owner('GET', diagnosticsPath)
          assert.equal(response.statusCode, 200, response.body)
          return response.json()
        }
        assert.equal((await request('GET', diagnosticsPath, { server })).statusCode, 401)
        assert.equal((await request('GET', diagnosticsPath, { server, session: editorCookie })).statusCode, 403)
        const health = await diagnostics()
        assert.deepEqual(Object.keys(health).sort(),
          ['integrations', 'pendingCommands', 'pendingRules', 'schemaVersion', 'serverVersion', 'socketCount', 'storageReady'])
        assert.equal(health.serverVersion, 'v1.0.0-test')
        assert.equal(health.schemaVersion, Number((await readV1Migrations()).at(-1).name.slice(0, 4)))
        assert.equal(health.socketCount, 0)
        assert.equal(health.pendingCommands, 0)
        assert.equal(health.storageReady, true)
        assert.deepEqual(health.integrations.find(item => item.id === enrolled.json().id), (await owner('GET', path)).json())
        assert.ok(!JSON.stringify(health).includes(fixture.credential))
        assert.ok(!JSON.stringify(health).includes(fixture.origin))
        const resources = async () => (await owner('GET', path + '/resources')).json().items
        const [resource] = await resources()
        assert.equal((await resources()).length, 1)
        assert.equal(resource.label, 'Fixture front light')
        assert.equal(resource.availability, 'ready')
        fixture.stateChange(fixture.entityId, { ...fixture.states[0], last_updated: '2026-01-01T01:02:03.000002Z',
          attributes: { friendly_name: 'Updated fixture light' } })
        await waitFor(async () => (await resources())[0]?.label === 'Updated fixture light')
        const renamedEntity = 'light.fixture_renamed'
        fixture.states = [{ ...fixture.states[0], entity_id: renamedEntity, attributes: { friendly_name: 'Renamed fixture light' } }]
        fixture.registry = fixture.registry.map(entry => entry.entity_id === fixture.entityId ? { ...entry, entity_id: renamedEntity } : entry)
        fixture.stateChange(fixture.entityId, null)
        await waitFor(async () => (await resources())[0]?.label === 'Renamed fixture light')
        await available('ready')
        assert.equal((await resources())[0].id, resource.id)

        await t.test('paired snapshots and streams isolate revisions, resource enablement and integration write policy', async t => {
          const space = (await owner('POST', '/spaces', { name: 'Snapshot space' })).json()
          const spacePath = '/spaces/' + space.id
          const share = path + '/resources/' + resource.id + '/enabled'
          // Start read-only so the snapshot shows controls appearing when device control is turned on.
          assert.equal((await owner('PUT', path + '/write-policy', { allowDeviceControl: false })).statusCode, 200)
          const display = (await owner('POST', spacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Snapshot screen' })).json()
          const displayPath = '/displays/' + display.id
          const registration = {
            formatVersion: 2, key: 'fixture.snapshot-power', release: '1', title: 'Snapshot power',
            inputs: { light: { capability: 'light.power.v1' } }, settingDefaults: {},
            layouts: [{ footprint: '1x1', root: { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' } } }],
          }
          const stage = async packageData => {
            const imported = await owner('POST', '/widgets/imports', packageData)
            assert.equal(imported.statusCode, 201, imported.body)
            const widget = imported.json()
            assert.equal((await owner('PUT', '/widgets/' + widget.definitionId + '/active', {
              versionId: widget.id, expectedActiveVersionId: null,
            })).statusCode, 200)
            return widget
          }
          const builtin = (await owner('GET', '/widgets')).json().items.find(widget => widget.key === 'haku.light')
          assert.ok(builtin)
          const versionPath = '/widgets/' + builtin.id + '/versions/' + builtin.activeVersionId
          const served = await request('GET', versionPath, { server, session: editorCookie })
          assert.equal(served.statusCode, 200, served.body)
          const widget = served.json()
          assert.equal(widget.package.key, 'haku.light')
          assert.equal(widget.digest, widgetPackageDigest(v2WidgetPackageSchema.parse(widget.package)))
          assert.deepEqual(widget.package.layouts.map(layout => layout.footprint), ['2x2', '4x2', '2x1', '1x1'])
          assert.equal((await request('GET', '/widgets', { server, session: editorCookie })).json().items.find(widget => widget.key === 'haku.light').id,
            builtin.id)
          assert.equal((await owner('DELETE', '/widgets/' + builtin.id)).json().code, 'BUILTIN_WIDGET')
          assert.equal((await owner('POST', '/widgets/imports', widget.package)).json().code, 'RESERVED_WIDGET_KEY')
          await assert.rejects(pool.query('UPDATE haku_v1.widget_definitions SET active_version_id = NULL WHERE id = $1', [builtin.id]),
            { code: '23514' })
          const widgetId = randomUUID()
          const draft = (await owner('GET', displayPath + '/draft')).json().configuration
          draft.pages[0].widgets.push({ id: widgetId, definitionId: widget.definitionId, bindings: { light: resource.id }, settings: {} })
          draft.pages[0].layouts.landscape.placements.push({ instanceId: widgetId, col: 0, row: 0, cols: 2, rows: 2 })
          assert.equal((await owner('PUT', displayPath + '/draft', { expectedVersion: 0, configuration: draft })).statusCode, 200)
          const published = await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null })
          assert.equal(published.statusCode, 201, published.body)
          let revisionId = published.json().id
          const pair = async displayId => {
            const link = await owner('POST', '/displays/' + displayId + '/pairing-links')
            const code = new URLSearchParams(new URL(link.json().pairingUrl).hash.slice(1)).get('pair')
            const paired = await request('POST', '/pairings/redeem', { server, payload: { displayId, code } })
            assert.equal(paired.statusCode, 201, paired.body)
            return authCookie(paired)
          }
          const cookie = await pair(display.id)
          await t.test('every v1 route matches OpenAPI and denies the wrong actor or origin', async () => {
            await verifyV1Authorization(server, registered, { origin, owner: ownerSession, editor: editorCookie, pairing: cookie })
          })
          assert.equal((await request('GET', diagnosticsPath, { server, session: cookie })).statusCode, 401)
          const originalPairing = (await request('GET', '/runtime/session', { server, session: cookie })).json().pairingId
          const snapshot = (session = cookie, id = revisionId) =>
            request('GET', '/runtime/snapshot?revisionId=' + id, { server, session })
          assert.equal((await snapshot(ownerSession)).statusCode, 401)
          const mismatch = await snapshot(cookie, randomUUID())
          assert.equal(mismatch.statusCode, 409)
          assert.equal(mismatch.json().currentRevisionId, revisionId)
          const privateSpace = (await owner('POST', '/spaces', { name: 'Other snapshot Space' })).json()
          const privateDisplay = (await owner('POST', '/spaces/' + privateSpace.id + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Other screen' })).json()
          const privateCookie = await pair(privateDisplay.id)
          const privateSnapshot = await snapshot(privateCookie)
          assert.equal(privateSnapshot.statusCode, 409)
          assert.equal(privateSnapshot.json().currentRevisionId, null)
          const first = await snapshot()
          assert.equal(first.statusCode, 200, first.body)
          const projection = v1RuntimeSnapshotSchema.parse(first.json())
          assert.equal(projection.definitions[0].id, widget.id)
          assert.equal(projection.widgets[0].inputs.light.availability, 'ready')
          assert.deepEqual(projection.widgets[0].inputs.light.value, { isOn: false })
          assert.deepEqual(projection.widgets[0].availableActions, [])
          assert.equal((await snapshot()).json().projectionVersion, projection.projectionVersion)

          const commandRequest = (isOn, overrides = {}) => ({
            commandId: randomUUID(), revisionId, instanceId: widgetId, inputKey: 'light', action: 'setPower', args: { isOn }, ...overrides,
          })
          const send = (payload, session = cookie, requestOrigin = origin) =>
            request('POST', '/runtime/commands', { server, payload, session, requestOrigin })
          const result = (id, session = cookie) => request('GET', '/runtime/commands/' + id, { server, session })
          assert.equal((await send(commandRequest(true), ownerSession)).statusCode, 401)
          assert.equal((await send(commandRequest(true), cookie, 'https://outside.test')).statusCode, 403)
          assert.equal((await send(commandRequest(true, { args: { isOn: { nested: true } } }))).statusCode, 400)
          assert.equal((await send(commandRequest(true, { action: 'Set-Power' }))).statusCode, 400)
          assert.equal((await send(commandRequest(true))).json().code, 'CONTROL_NOT_ALLOWED')
          assert.equal((await send(commandRequest(true, { revisionId: randomUUID() }))).json().code, 'REVISION_CHANGED')

          const baseUrl = await server.listen({ host: '127.0.0.1', port: 0 })
          const streamUrl = 'ws' + baseUrl.slice(4) + '/api/v1/runtime/stream'
          const refused = (cookie, originHeader, protocol) => new Promise(resolve => {
            const socket = new WebSocket(streamUrl, protocol, { headers: { cookie, origin: originHeader } })
            socket.once('error', error => resolve(error.message))
          })
          assert.match(await refused(cookie, 'https://wrong.test', v1DisplaySubprotocol), /403/)
          const incompatible = await new Promise((resolve, reject) => {
            const socket = new WebSocket(streamUrl, 'wrong-protocol', { headers: { cookie, origin } })
            socket.once('error', reject)
            socket.once('unexpected-response', (request, response) => {
              response.resume()
              request.destroy()
              resolve({ status: response.statusCode, protocol: response.headers['sec-websocket-protocol'], upgrade: response.headers.upgrade })
            })
          })
          assert.deepEqual(incompatible, { status: 426, protocol: v1DisplaySubprotocol, upgrade: 'websocket' })
          assert.match(await refused(ownerSession, origin, v1DisplaySubprotocol), /401/)
          t.mock.timers.enable({ apis: ['setInterval'] })
          t.after(() => t.mock.timers.reset())
          function connect(session) {
            const socket = new WebSocket(streamUrl, v1DisplaySubprotocol, { headers: { cookie: session, origin } })
            const frames = []
            socket.on('message', data => frames.push(v1DisplayStreamSchema.parse(JSON.parse(data.toString()))))
            t.after(() => socket.terminate())
            return { socket, frames, wait: predicate => waitFor(() => frames.find(predicate)) }
          }
          const live = connect(cookie)
          const privateStream = connect(privateCookie)
          const initialSync = await live.wait(frame => frame.type === 'sync')
          assert.equal((await privateStream.wait(frame => frame.type === 'sync')).revisionId, null)
          assert.equal((await diagnostics()).socketCount, 2)
          assert.equal(live.socket.protocol, v1DisplaySubprotocol)
          assert.deepEqual(initialSync, { type: 'sync', v: 1, seq: 1, revisionId, projectionVersion: projection.projectionVersion })
          t.mock.timers.tick(15000)
          assert.equal((await live.wait(frame => frame.type === 'heartbeat')).seq, 2)

          const policy = enabled => owner('PUT', path + '/write-policy', { allowDeviceControl: enabled })
          assert.equal((await policy(true)).statusCode, 200)
          const allowed = v1RuntimeSnapshotSchema.parse((await snapshot()).json())
          assert.ok(allowed.projectionVersion > projection.projectionVersion)
          assert.deepEqual(allowed.widgets[0].availableActions, [{ inputKey: 'light', action: 'setPower' }])
          assert.equal((await live.wait(frame => frame.type === 'state' && frame.widgets[0].availableActions.length)).projectionVersion,
            allowed.projectionVersion)
          assert.equal((await policy(false)).statusCode, 200)
          const disabled = await live.wait(frame => frame.type === 'state' && frame.projectionVersion > allowed.projectionVersion)
          assert.deepEqual(disabled.widgets[0].availableActions, [])
          assert.deepEqual(disabled.widgets[0].inputs.light.value, { isOn: false })
          assert.equal((await send(commandRequest(true))).json().code, 'CONTROL_NOT_ALLOWED')
          assert.equal((await policy(true)).statusCode, 200)
          const writes = (await owner('GET', '/owner/audit')).json().items.filter(item => item.action.startsWith('integration.write.'))
          assert.deepEqual(writes.slice(0, 3).map(item => item.action), ['integration.write.enable', 'integration.write.disable', 'integration.write.enable'])
          // HAK-121: arguments are checked against the capability's schema, and only declared actions are allowed.
          for (const args of [{ isOn: 'yes' }, { isOn: true, other: 1 }, {}]) {
            const rejected = await send(commandRequest(true, { args }))
            assert.deepEqual([rejected.statusCode, rejected.json().code], [422, 'INVALID_ARGUMENTS'], JSON.stringify(args))
          }
          assert.equal((await send(commandRequest(true, { action: 'setLevel', args: { level: 40 } }))).json().code, 'CONTROL_NOT_ALLOWED')
          const startCommand = commandRequest(true)
          const [accepted, retry] = await Promise.all([send(startCommand), send(startCommand)])
          assert.equal(accepted.statusCode, 202, accepted.body)
          assert.equal(retry.statusCode, 202, retry.body)
          assert.equal(v1CommandSchema.parse(accepted.json()).commandId, startCommand.commandId)
          assert.equal(v1CommandSchema.parse(retry.json()).expiresAt, accepted.json().expiresAt)
          assert.equal((await result(startCommand.commandId, privateCookie)).statusCode, 404)
          assert.equal((await send({ ...startCommand, args: { isOn: false } })).json().code, 'COMMAND_ID_REUSED')
          await waitFor(() => fixture.serviceCalls.length === 1)
          assert.deepEqual(fixture.serviceCalls[0], {
            type: 'call_service', domain: 'light', service: 'turn_on', target: { entity_id: renamedEntity },
          })
          assert.equal((await result(startCommand.commandId)).json().status, 'dispatching')
          assert.equal((await diagnostics()).pendingCommands, 1)
          assert.equal((await send(commandRequest(false))).statusCode, 429)
          // An unchanged provider report cannot confirm an invocation.
          fixture.stateChange(renamedEntity, fixture.states[0])
          await sleep(30)
          assert.equal((await result(startCommand.commandId)).json().status, 'dispatching')
          fixture.stateChange(renamedEntity, { ...fixture.states[0], state: 'on', last_updated: '2026-01-01T01:02:03.000005Z' })
          const commandNotice = await live.wait(frame => frame.type === 'command.result' && frame.commandId === startCommand.commandId)
          assert.equal(commandNotice.revisionId, revisionId)
          assert.equal(commandNotice.outcome, 'confirmed')
          assert.equal((await result(startCommand.commandId)).json().status, 'confirmed')
          assert.equal((await diagnostics()).pendingCommands, 0)
          assert.equal((await send(startCommand)).json().status, 'confirmed')
          const reconnected = connect(cookie)
          await reconnected.wait(frame => frame.type === 'sync')
          t.mock.timers.tick(15000)
          await reconnected.wait(frame => frame.type === 'heartbeat')
          assert.ok(reconnected.frames.every(frame => frame.type !== 'command.result'))
          reconnected.socket.terminate()
          const noOp = commandRequest(true)
          assert.equal((await send(noOp)).statusCode, 202)
          assert.equal((await live.wait(frame => frame.type === 'command.result' && frame.commandId === noOp.commandId)).outcome, 'confirmed')
          assert.equal(fixture.serviceCalls.length, 1)
          fixture.serviceReply = () => ({ success: false, error: { code: 'unauthorized' } })
          const rejected = commandRequest(false)
          assert.equal((await send(rejected)).statusCode, 202)
          assert.equal((await live.wait(frame => frame.type === 'command.result' && frame.commandId === rejected.commandId)).outcome, 'failed')
          fixture.serviceReply = () => ({ success: false, error: { code: 'home_assistant_error' } })
          const uncertain = commandRequest(false)
          assert.equal((await send(uncertain)).statusCode, 202)
          assert.equal((await live.wait(frame => frame.type === 'command.result' && frame.commandId === uncertain.commandId)).outcome, 'unknown')
          assert.equal((await send(commandRequest(false))).json().code, 'RESOURCE_UNAVAILABLE')
          fixture.serviceReply = () => ({ success: true, result: {} })
          fixture.stateChange(renamedEntity, { ...fixture.states[0], state: 'on', last_updated: '2026-01-01T01:02:03.000006Z' })
          await waitFor(async () => (await snapshot()).json().widgets[0].inputs.light.availability === 'ready')
          const different = commandRequest(false)
          assert.equal((await send(different)).statusCode, 202)
          await waitFor(() => fixture.serviceCalls.length === 4)
          fixture.stateChange(renamedEntity, { ...fixture.states[0], state: 'on', last_updated: '2026-01-01T01:02:03.000007Z' })
          const differentNotice = await waitFor(() => live.frames.find(frame =>
            frame.type === 'command.result' && frame.commandId === different.commandId), 650)
          assert.equal(differentNotice.outcome, 'different')
          const observed = await live.wait(frame => frame.type === 'state' && frame.widgets[0].inputs.light.value?.isOn)
          assert.ok(observed.projectionVersion > allowed.projectionVersion)
          assert.ok(privateStream.frames.every(frame => frame.type === 'sync' || frame.type === 'heartbeat'))
          const priorRevisionCommand = commandRequest(false)
          assert.equal((await send(priorRevisionCommand)).statusCode, 202)
          await waitFor(() => fixture.serviceCalls.length === 5)
          const oldRevision = revisionId
          const switched = await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: oldRevision })
          assert.equal(switched.statusCode, 201, switched.body)
          revisionId = switched.json().id
          const revisionSync = await live.wait(frame => frame.type === 'sync' && frame.revisionId === revisionId)
          fixture.stateChange(renamedEntity, { ...fixture.states[0], state: 'off', last_updated: '2026-01-01T01:02:03.000008Z' })
          await waitFor(async () => (await result(priorRevisionCommand.commandId)).json().status === 'confirmed')
          await live.wait(frame => frame.seq > revisionSync.seq && frame.type === 'state' && frame.widgets[0].inputs.light.value?.isOn === false)
          t.mock.timers.tick(15000)
          await live.wait(frame => frame.seq > revisionSync.seq && frame.type === 'heartbeat')
          assert.ok(live.frames.every(frame => frame.type !== 'command.result' || frame.commandId !== priorRevisionCommand.commandId))
          assert.equal((await snapshot(cookie, oldRevision)).statusCode, 409)
          assert.equal((await owner('PUT', share, { enabled: false })).statusCode, 200)
          const revoked = v1RuntimeSnapshotSchema.parse((await snapshot()).json())
          assert.ok(revoked.projectionVersion > allowed.projectionVersion)
          assert.deepEqual(revoked.widgets[0].availableActions, [])
          assert.deepEqual(revoked.widgets[0].inputs.light, { availability: 'unavailable', value: null, receivedAt: null })
          assert.equal(revoked.configuration.pages[0].widgets[0].bindings.light, resource.id)
          // The published binding stays, so a disabled resource arrives as a state frame rather than a new sync.
          assert.equal((await live.wait(frame => frame.type === 'state' && frame.projectionVersion === revoked.projectionVersion)).widgets[0]
            .inputs.light.availability, 'unavailable')
          assert.equal((await owner('GET', displayPath + '/publications/' + revisionId)).json().configuration.pages[0].widgets[0].bindings.light,
            resource.id)
          const closed = once(live.socket, 'close')
          const renewed = await pair(display.id)
          assert.equal((await live.wait(frame => frame.type === 'revoked')).pairingId, originalPairing)
          assert.equal((await closed)[0], 1008)
          assert.deepEqual(live.frames.map(frame => frame.seq), live.frames.map((_frame, index) => index + 1))
          assert.equal((await snapshot(cookie)).statusCode, 410)
          assert.equal((await snapshot(renewed)).statusCode, 200)
          assert.equal((await result(startCommand.commandId)).statusCode, 410)
          assert.equal((await result(startCommand.commandId, renewed)).statusCode, 404)
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          assert.deepEqual((await snapshot(renewed)).json().widgets[0].availableActions, [{ inputKey: 'light', action: 'setPower' }])
          const invalid = connect(renewed)
          assert.equal((await invalid.wait(frame => frame.type === 'sync')).revisionId, revisionId)
          const policyClose = once(invalid.socket, 'close')
          invalid.socket.send('client application message')
          assert.equal((await policyClose)[0], 1008)
          const slow = connect(renewed)
          await slow.wait(frame => frame.type === 'sync')
          const socketCount = (await diagnostics()).socketCount
          const backpressureClose = once(slow.socket, 'close')
          const bufferedAmount = t.mock.getter(WebSocket.prototype, 'bufferedAmount', () => v1DisplayFrameMaxBytes)
          t.mock.timers.tick(15000)
          assert.equal((await backpressureClose)[0], 1013)
          bufferedAmount.mock.restore()
          await waitFor(async () => (await diagnostics()).socketCount < socketCount)

          const manyInputs = Object.fromEntries(Array.from({ length: 10 }, (_, index) => ['sensor' + index, { capability: 'light.power.v1' }]))
          const defaults = { label: '', detail: '', hint: '' }
          const large = await stage({
            ...registration, key: 'fixture.snapshot-budget', inputs: manyInputs, settingDefaults: defaults,
            layouts: [{ footprint: '1x1', root: { type: 'text', text: { bind: 'setting.label' }, role: 'label' } }],
          })
          const tooBig = structuredClone(draft)
          // A generated 10 × 10 grid (ADR-028), so 90 widgets fit.
          tooBig.profiles.landscape = generateGrid({ widthCssPx: 800, heightCssPx: 800 })
          const page = tooBig.pages[0]
          page.widgets = []
          page.layouts.landscape.placements = []
          const long = '\u0800'.repeat(512)
          for (let index = 0; index < 90; index++) {
            const instanceId = randomUUID()
            page.widgets.push({
              id: instanceId, definitionId: large.definitionId, settings: { label: long, detail: long, hint: long },
              bindings: Object.fromEntries(Object.keys(manyInputs).map(key => [key, resource.id])),
            })
            page.layouts.landscape.placements.push({ instanceId, col: index % 10, row: Math.floor(index / 10), cols: 1, rows: 1 })
          }
          const oversizeDraft = await owner('PUT', displayPath + '/draft', { expectedVersion: 1, configuration: tooBig })
          assert.equal(oversizeDraft.statusCode, 200, oversizeDraft.body)
          const oversize = await owner('POST', displayPath + '/publications', { expectedVersion: 2, expectedRevisionId: revisionId })
          assert.equal(oversize.statusCode, 422, oversize.body)
          assert.equal(oversize.json().code, 'PUBLICATION_TOO_LARGE')
          assert.equal((await snapshot(renewed)).json().revisionId, revisionId)

          // Freeze the worker to exercise exact interleavings without racing a polling timer.
          await commands.close()
          const commandStore = createCommandStore(pool, () => true)
          const pairedToken = renewed.slice(renewed.indexOf('=') + 1)
          const canceled = commandRequest(false)
          assert.equal((await policy(true)).statusCode, 200)
          await commandStore.submit(pairedToken, canceled)
          const [queued] = await commandStore.queued()
          assert.equal((await policy(false)).statusCode, 200)
          assert.deepEqual((await snapshot(renewed)).json().widgets[0].availableActions, [])
          assert.equal((await policy(true)).statusCode, 200)
          const revokedClaim = await commandStore.claim(queued)
          assert.equal(revokedClaim.notice.outcome, 'canceled')
          assert.equal(revokedClaim.target, undefined)
          assert.equal((await result(canceled.commandId, renewed)).json().status, 'canceled')
          assert.equal(fixture.serviceCalls.length, 5)

          const reShared = commandRequest(false)
          await commandStore.submit(pairedToken, reShared)
          const [queuedBeforeUnshare] = await commandStore.queued()
          assert.equal((await owner('PUT', share, { enabled: false })).statusCode, 200)
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          assert.equal((await commandStore.claim(queuedBeforeUnshare)).notice.outcome, 'canceled')
          assert.equal(fixture.serviceCalls.length, 5)

          const interrupted = commandRequest(false)
          await commandStore.submit(pairedToken, interrupted)
          const [interruption] = await commandStore.queued()
          const claims = await Promise.all([commandStore.claim(interruption), commandStore.claim(interruption)])
          assert.equal(claims.filter(Boolean).length, 1)
          // Startup classifies an interrupted provider call separately from an unsent queued operation.
          await commandStore.expire(true)
          assert.equal((await result(interrupted.commandId, renewed)).json().status, 'unknown')
          assert.equal(fixture.serviceCalls.length, 5)
          const unsent = commandRequest(false)
          await commandStore.submit(pairedToken, unsent)
          await commandStore.expire(true)
          assert.equal((await result(unsent.commandId, renewed)).json().status, 'canceled')
          await setupDb.query(`
            UPDATE haku_v1.runtime_commands SET created_at = statement_timestamp() - interval '25 hours' WHERE command_id = $1
          `, [unsent.commandId])
          assert.equal((await result(unsent.commandId, renewed)).statusCode, 404)
          await commandStore.prune()
          assert.equal((await setupDb.query('SELECT 1 FROM haku_v1.runtime_commands WHERE command_id = $1', [unsent.commandId])).rowCount, 0)
        })

        await t.test('Owner Context rules follow their published page, resource capability and resource enablement', async () => {
          const space = (await owner('POST', '/spaces', { name: 'Context Space' })).json()
          const spacePath = '/spaces/' + space.id
          const share = path + '/resources/' + resource.id + '/enabled'
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          const display = (await owner('POST', spacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Context screen' })).json()
          const displayPath = '/displays/' + display.id
          const catalog = displayPath + '/context-rules'
          const initial = (await owner('GET', displayPath + '/draft')).json().configuration
          const page = { ...initial.pages[0], id: randomUUID(), name: 'Alerts' }
          const configuration = { ...initial, pages: [...initial.pages, page], pageOrder: [...initial.pageOrder, page.id] }
          let revisionId = null
          async function publish(configuration, prior) {
            const saved = await owner('PUT', displayPath + '/draft', { expectedVersion: prior, configuration })
            assert.equal(saved.statusCode, 200, saved.body)
            const published = await owner('POST', displayPath + '/publications', { expectedVersion: prior + 1, expectedRevisionId: revisionId })
            assert.equal(published.statusCode, 201, published.body)
            revisionId = published.json().id
          }
          const definition = {
            name: 'Show alerts', resourceId: resource.id, capability: 'light.power.v1', eventName: 'changed',
            predicate: { field: 'isOn', comparison: 'eq', value: true }, targetPageId: page.id, priority: 25, holdSeconds: 30,
          }
          const insert = patch => owner('POST', catalog, { ...definition, ...patch })
          const listed = async () => (await owner('GET', catalog)).json().items.map(item => v1RuleSchema.parse(item))
          assert.equal((await insert()).statusCode, 422)
          await publish(configuration, 0)
          assert.equal((await request('GET', catalog, { server, session: editorCookie })).statusCode, 403)
          assert.equal((await request('POST', catalog, { server, session: editorCookie, payload: definition })).statusCode, 403)
          assert.equal((await insert({ eventName: 'anything' })).statusCode, 400)
          assert.equal((await insert({ predicate: { field: 'isOn', comparison: 'gt', value: true } })).statusCode, 400)
          assert.equal((await insert({ holdSeconds: 301 })).statusCode, 400)
          assert.equal((await insert({ targetPageId: randomUUID() })).statusCode, 422)
          assert.equal((await insert({ capability: 'sensor.number.v1', predicate: { field: 'value', comparison: 'lt', value: 42 } })).statusCode, 422)
          assert.equal((await owner('PUT', share, { enabled: false })).statusCode, 200)
          assert.equal((await insert()).statusCode, 422)
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          const created = await insert()
          assert.equal(created.statusCode, 201, created.body)
          let rule = v1RuleSchema.parse(created.json())
          assert.equal(rule.enabled, false)
          assert.equal(rule.version, 1)
          assert.deepEqual(rule.definition, definition)
          const rulePath = '/context-rules/' + rule.id
          const activate = (expectedVersion, enabled = true) => owner('PUT', rulePath + '/enabled', { expectedVersion, enabled })
          const changes = await Promise.all([activate(1), activate(1)])
          assert.deepEqual(changes.map(change => change.statusCode).sort(), [200, 409])
          rule = v1RuleSchema.parse(changes.find(change => change.statusCode === 200).json())
          assert.equal(rule.version, 2)
          assert.equal(rule.enabled, true)
          const start = fixture.states[0]
          const next = { ...start, state: 'on', last_updated: new Date().toISOString() }
          const final = { ...next, state: 'off', last_updated: new Date(Date.parse(next.last_updated) + 1).toISOString() }
          fixture.stateChange(renamedEntity, next, start)
          fixture.stateChange(renamedEntity, next, start)
          fixture.stateChange(renamedEntity, final, next)
          const haEvents = await waitFor(async () => {
            const { rows } = await setupDb.query(`
              SELECT event.value, job.rule_version FROM haku_v1.context_event_jobs AS job
              JOIN haku_v1.context_events AS event ON event.id = job.event_id
              WHERE job.rule_id = $1 ORDER BY event.occurred_at
            `, [rule.id])
            return rows.length >= 2 ? rows : undefined
          })
          assert.deepEqual(haEvents, [{ value: { isOn: true }, rule_version: 2 }, { value: { isOn: false }, rule_version: 2 }])
          assert.deepEqual((await owner('GET', path + '/impact')).json().ruleIds, [rule.id])
          const dependency = await owner('DELETE', path)
          assert.equal(dependency.statusCode, 409, dependency.body)
          assert.deepEqual(dependency.json().affectedRuleIds, [rule.id])
          const updated = await owner('PUT', rulePath, { expectedVersion: 2, definition: { ...definition, name: 'Show front light' } })
          assert.equal(updated.statusCode, 200, updated.body)
          rule = v1RuleSchema.parse(updated.json())
          assert.equal(rule.enabled, false)
          assert.equal(rule.version, 3)
          assert.equal((await activate(2)).json().code, 'RULE_CHANGED')
          assert.equal((await activate(3)).json().enabled, true)
          assert.equal((await owner('PUT', share, { enabled: false })).statusCode, 200)
          assert.equal((await listed())[0].enabled, false)
          assert.equal((await activate(4)).statusCode, 422)
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          assert.equal((await listed())[0].enabled, false)
          assert.equal((await activate(4)).json().enabled, true)
          await publish(initial, 1)
          assert.equal((await listed())[0].enabled, false)
          assert.equal((await activate(5)).statusCode, 422)
          await publish(configuration, 2)
          assert.equal((await listed())[0].enabled, false)
          assert.equal((await activate(5)).json().enabled, true)

          const second = await insert({ name: 'Another trigger' })
          assert.equal(second.statusCode, 201, second.body)
          const firstPage = (await owner('GET', catalog + '?limit=1')).json()
          assert.equal(firstPage.items.length, 1)
          assert.ok(firstPage.nextCursor)
          const nextPage = (await owner('GET', catalog + '?limit=1&cursor=' + firstPage.nextCursor)).json()
          assert.notEqual(firstPage.items[0].id, nextPage.items[0].id)
          assert.equal(nextPage.nextCursor, null)
          const history = await setupDb.query('SELECT version, name FROM haku_v1.context_rule_versions WHERE rule_id = $1 ORDER BY version', [rule.id])
          assert.deepEqual(history.rows.map(row => row.version), [1, 2, 3, 4, 5, 6])
          assert.equal(history.rows[0].name, definition.name)
          await assert.rejects(pool.query('UPDATE haku_v1.context_rule_versions SET name = $2 WHERE rule_id = $1', [rule.id, 'Blocked']),
            error => error.code === '42501')
          assert.equal((await owner('DELETE', rulePath)).statusCode, 204)
          assert.deepEqual((await owner('GET', path + '/impact')).json().ruleIds, [])
          assert.equal((await activate(6)).statusCode, 404)
          assert.equal((await listed())[0].id, second.json().id)
          const secondPath = '/context-rules/' + second.json().id + '/enabled'
          const activateSecond = version => owner('PUT', secondPath, { expectedVersion: version, enabled: true })
          assert.equal((await activateSecond(1)).json().enabled, true)
          await setupDb.query("UPDATE haku_v1.resources SET capabilities = ARRAY['sensor.number.v1'] WHERE id = $1", [resource.id])
          assert.equal((await listed())[0].enabled, false)
          await setupDb.query("UPDATE haku_v1.resources SET capabilities = ARRAY['light.power.v1'] WHERE id = $1", [resource.id])
          assert.equal((await listed())[0].enabled, false)
          assert.equal((await activateSecond(2)).json().enabled, true)
          assert.equal((await owner('DELETE', displayPath)).statusCode, 204)
          assert.deepEqual((await owner('GET', path + '/impact')).json().ruleIds, [])
        })

        await t.test('Context evaluation fences captured activations and commits one ranked effect per display', async () => {
          while (await evaluateNextContextEvent(pool)) { /* Drain earlier provider fixtures. */ }
          const space = (await owner('POST', '/spaces', { name: 'Context evaluation Space' })).json()
          const spacePath = '/spaces/' + space.id
          const display = (await owner('POST', spacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Context evaluation screen' })).json()
          const displayPath = '/displays/' + display.id
          const configuration = (await owner('GET', displayPath + '/draft')).json().configuration
          for (const name of ['Alert A', 'Alert B']) {
            const page = { ...configuration.pages[0], name, id: randomUUID() }
            configuration.pages.push(page)
            configuration.pageOrder.push(page.id)
          }
          assert.equal((await owner('PUT', displayPath + '/draft', { expectedVersion: 0, configuration })).statusCode, 200)
          const published = await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null })
          assert.equal(published.statusCode, 201, published.body)
          const revisionId = published.json().id
          const setEnabled = (id, expectedVersion, enabled) =>
            owner('PUT', '/context-rules/' + id + '/enabled', { expectedVersion, enabled })
          async function newRule(name, priority, targetPageId) {
            const created = await owner('POST', displayPath + '/context-rules', {
              name, priority, targetPageId, resourceId: resource.id, capability: 'light.power.v1', eventName: 'changed',
              predicate: { field: 'isOn', comparison: 'eq', value: true }, holdSeconds: 60,
            })
            assert.equal(created.statusCode, 201, created.body)
            const enabled = await setEnabled(created.json().id, 1, true)
            assert.equal(enabled.statusCode, 200, enabled.body)
            return v1RuleSchema.parse(enabled.json())
          }
          const top = await Promise.all([
            newRule('Alert A', 10, configuration.pages[1].id),
            newRule('Alert B', 10, configuration.pages[2].id),
          ])
          const [winner, runnerUp] = top.sort((a, b) => a.id.localeCompare(b.id))
          const low = await newRule('Default alert', 0, configuration.homePageId)
          const integrationId = path.split('/').at(-1)
          const generation = async () => (await setupDb.query(
            'SELECT connection_generation FROM haku_v1.integrations WHERE id = $1', [integrationId],
          )).rows[0].connection_generation
          let eventClock = 0
          const ingest = createContextIngress(pool, () => eventClock)
          async function queue(isOn) {
            const eventId = randomUUID()
            eventClock += 1000
            await ingest(integrationId, {
              v: 1, seq: 1, type: 'event', eventId, generation: await generation(), key: fixture.registryId,
              capability: 'light.power.v1', name: 'changed', occurredAt: new Date().toISOString(), value: { isOn },
            })
            return eventId
          }
          const runs = async id => (await owner('GET', '/context-rules/' + id + '/runs')).json().items.map(run => v1RuleRunSchema.parse(run))
          const intent = async () => (await setupDb.query(`
            SELECT intent.id, intent.revision_id, intent.page_id, active.rule_id
            FROM haku_v1.context_navigation_intents AS intent
            JOIN haku_v1.context_rule_activations AS active ON active.id = intent.activation_id WHERE intent.display_id = $1
          `, [display.id])).rows[0]
          await queue(true)
          assert.equal((await diagnostics()).pendingRules, 3)
          await setupDb.query(`
            CREATE FUNCTION haku_v1.reject_test_run() RETURNS trigger LANGUAGE plpgsql AS
            $$ BEGIN RAISE EXCEPTION 'Forced test rollback'; END $$;
            CREATE TRIGGER reject_test_run BEFORE INSERT ON haku_v1.context_rule_runs
            FOR EACH ROW EXECUTE FUNCTION haku_v1.reject_test_run();
          `)
          try {
            await assert.rejects(evaluateNextContextEvent(pool), /Forced test rollback/)
            assert.equal(await intent(), undefined)
            assert.deepEqual(await runs(winner.id), [])
          } finally {
            await setupDb.query('DROP TRIGGER reject_test_run ON haku_v1.context_rule_runs')
            await setupDb.query('DROP FUNCTION haku_v1.reject_test_run()')
          }
          const processed = await Promise.all([evaluateNextContextEvent(pool), evaluateNextContextEvent(pool)])
          assert.deepEqual(processed.sort(), [false, true])
          assert.equal((await diagnostics()).pendingRules, 0)
          const firstIntent = await intent()
          assert.deepEqual(firstIntent, {
            id: firstIntent.id, revision_id: revisionId, page_id: winner.definition.targetPageId, rule_id: winner.id,
          })
          assert.deepEqual((await runs(winner.id)).map(run => run.outcome), ['applied'])
          assert.deepEqual((await runs(runnerUp.id)).map(run => run.outcome), ['superseded'])
          assert.deepEqual((await runs(low.id)).map(run => run.outcome), ['superseded'])
          assert.equal((await request('GET', '/context-rules/' + winner.id + '/runs', { server, session: editorCookie })).statusCode, 403)

          await queue(false)
          assert.equal(await evaluateNextContextEvent(pool), true)
          assert.equal((await runs(winner.id))[0].reason, 'predicate_false')
          assert.equal((await intent()).id, firstIntent.id)
          const expired = await queue(true)
          await setupDb.query(`
            UPDATE haku_v1.context_events SET received_at = statement_timestamp() - interval '20 seconds',
              expires_at = statement_timestamp() - interval '10 seconds' WHERE provider_event_id = $1
          `, [expired])
          assert.equal(await evaluateNextContextEvent(pool), true)
          assert.equal((await runs(winner.id))[0].outcome, 'expired')

          await queue(true)
          assert.equal((await setEnabled(winner.id, 2, false)).statusCode, 200)
          assert.equal((await setEnabled(winner.id, 3, true)).statusCode, 200)
          assert.equal(await intent(), undefined)
          assert.equal(await evaluateNextContextEvent(pool), true)
          assert.equal((await runs(winner.id))[0].reason, 'scope_changed')
          assert.equal((await intent()).rule_id, runnerUp.id)

          await queue(true)
          const old = await generation()
          assert.equal((await owner('POST', path + '/reconnect')).statusCode, 202)
          await waitFor(async () => {
            const replacement = await generation()
            return replacement && replacement !== old && (await owner('GET', path)).json().status === 'ready'
          })
          assert.equal(await evaluateNextContextEvent(pool), true)
          assert.equal((await runs(winner.id))[0].reason, 'provider_changed')
          const pageOfRuns = '/context-rules/' + winner.id + '/runs?limit=1'
          const recent = (await owner('GET', pageOfRuns)).json()
          assert.equal(recent.items.length, 1)
          assert.ok(recent.nextCursor)
          const earlier = (await owner('GET', pageOfRuns + '&cursor=' + recent.nextCursor)).json()
          assert.notEqual(earlier.items[0].id, recent.items[0].id)
        })

        await t.test('paired Context navigation expires safely, respects manual choices and fences provider reconnect', async t => {
          const space = (await owner('POST', '/spaces', { name: 'Paired Context Space' })).json()
          const spacePath = '/spaces/' + space.id
          const share = path + '/resources/' + resource.id + '/enabled'
          assert.equal((await owner('PUT', share, { enabled: true })).statusCode, 200)
          const display = (await owner('POST', spacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Context kiosk' })).json()
          const displayPath = '/displays/' + display.id
          const draft = (await owner('GET', displayPath + '/draft')).json().configuration
          const quiet = 'quiet-room'
          const alert = 'status/alert'
          const configuration = structuredClone(draft)
          configuration.pages.push({ ...draft.pages[0], id: quiet, name: 'Quiet room' }, { ...draft.pages[0], id: alert, name: 'Alert' })
          configuration.pageOrder.push(quiet, alert)
          assert.equal((await owner('PUT', displayPath + '/draft', { expectedVersion: 0, configuration })).statusCode, 200)
          const published = await owner('POST', displayPath + '/publications', { expectedVersion: 1, expectedRevisionId: null })
          assert.equal(published.statusCode, 201, published.body)
          let revisionId = published.json().id
          const definition = {
            name: 'Show status alert', priority: 100, targetPageId: alert, resourceId: resource.id, capability: 'light.power.v1', eventName: 'changed',
            predicate: null, holdSeconds: 2,
          }
          const rule = await owner('POST', displayPath + '/context-rules', definition)
          assert.equal(rule.statusCode, 201, rule.body)
          const rulePath = '/context-rules/' + rule.json().id
          assert.equal((await owner('PUT', rulePath + '/enabled', { expectedVersion: 1, enabled: true })).statusCode, 200)
          const otherDisplay = (await owner('POST', spacePath + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Second Context kiosk' })).json()
          const otherPublished = await owner('POST', '/displays/' + otherDisplay.id + '/publications', { expectedVersion: 0, expectedRevisionId: null })
          assert.equal(otherPublished.statusCode, 201, otherPublished.body)
          const otherRevisionId = otherPublished.json().id
          async function pair(displayId) {
            const link = await owner('POST', '/displays/' + displayId + '/pairing-links')
            const code = new URLSearchParams(new URL(link.json().pairingUrl).hash.slice(1)).get('pair')
            const pairResult = await request('POST', '/pairings/redeem', { server, payload: { displayId, code } })
            assert.equal(pairResult.statusCode, 201, pairResult.body)
            return authCookie(pairResult)
          }
          const cookie = await pair(display.id)
          const otherCookie = await pair(otherDisplay.id)
          const manual = (pageId, session = cookie, revision = revisionId) =>
            request('POST', '/runtime/navigation', { server, session, payload: { revisionId: revision, pageId } })
          const snapshot = async (session = cookie, revision = revisionId) => {
            const result = await request('GET', '/runtime/snapshot?revisionId=' + revision, { server, session })
            assert.equal(result.statusCode, 200, result.body)
            return v1RuntimeSnapshotSchema.parse(result.json()).navigation
          }
          function connect(session) {
            const port = server.server.address().port
            const socket = new WebSocket('ws://127.0.0.1:' + port + '/api/v1/runtime/stream', v1DisplaySubprotocol, { headers: { cookie: session, origin } })
            const frames = []
            socket.on('message', bytes => frames.push(v1DisplayStreamSchema.parse(JSON.parse(bytes.toString()))))
            t.after(() => socket.terminate())
            return { frames, socket, wait: predicate => waitFor(() => frames.find(predicate), 225) }
          }
          const live = connect(cookie)
          const unrelated = connect(otherCookie)
          assert.equal((await live.wait(frame => frame.type === 'sync')).revisionId, revisionId)
          assert.equal((await unrelated.wait(frame => frame.type === 'sync')).revisionId, otherRevisionId)
          assert.equal((await manual(quiet, ownerSession)).statusCode, 401)
          assert.equal((await manual(quiet, otherCookie)).statusCode, 409)
          assert.equal((await manual('unpublished-page')).statusCode, 422)
          assert.equal((await manual(quiet, cookie, randomUUID())).statusCode, 409)

          const integrationId = path.split('/').at(-1)
          const generation = async () => (await setupDb.query('SELECT connection_generation FROM haku_v1.integrations WHERE id = $1',
            [integrationId])).rows[0].connection_generation
          let eventClock = 0
          const ingest = createContextIngress(pool, () => eventClock)
          async function queue() {
            eventClock += 1000
            await ingest(integrationId, {
              v: 1, seq: 1, type: 'event', eventId: randomUUID(), generation: await generation(), key: fixture.registryId,
              capability: 'light.power.v1', name: 'changed', occurredAt: new Date().toISOString(), value: { isOn: true },
            })
          }
          await queue()
          assert.equal((await manual(quiet)).statusCode, 204)
          context.wake()
          await waitFor(async () => (await owner('GET', rulePath + '/runs')).json().items[0]?.reason === 'manual_override')
          assert.equal(await snapshot(), null)

          await queue()
          context.wake()
          const navigation = await live.wait(frame => frame.type === 'navigation')
          assert.equal(navigation.pageId, alert)
          assert.equal(navigation.returnPageId, quiet)
          assert.equal((await snapshot()).navigationId, navigation.navigationId)
          assert.equal(await snapshot(otherCookie, otherRevisionId), null)
          assert.ok(unrelated.frames.every(frame => frame.type !== 'navigation'))
          const restored = connect(cookie)
          assert.equal((await restored.wait(frame => frame.type === 'navigation')).navigationId, navigation.navigationId)
          restored.socket.terminate()
          const expired = await live.wait(frame => frame.type === 'sync' && frame.seq > navigation.seq)
          assert.equal(await snapshot(), null)

          await queue()
          context.wake()
          const needsOverride = await live.wait(frame => frame.type === 'navigation' && frame.seq > expired.seq)
          assert.equal((await manual(quiet)).statusCode, 204)
          const overridden = await live.wait(frame => frame.type === 'sync' && frame.seq > needsOverride.seq)
          assert.equal(await snapshot(), null)

          configuration.pages = configuration.pages.filter(page => page.id !== quiet)
          configuration.pageOrder = configuration.pageOrder.filter(page => page !== quiet)
          assert.equal((await owner('PUT', displayPath + '/draft', { expectedVersion: 1, configuration })).statusCode, 200)
          const changed = await owner('POST', displayPath + '/publications', { expectedVersion: 2, expectedRevisionId: revisionId })
          assert.equal(changed.statusCode, 201, changed.body)
          revisionId = changed.json().id
          await live.wait(frame => frame.type === 'sync' && frame.revisionId === revisionId)
          await queue()
          context.wake()
          const homeFallback = await live.wait(frame => frame.type === 'navigation' && frame.seq > overridden.seq)
          assert.equal(homeFallback.returnPageId, configuration.homePageId)
          const old = await generation()
          assert.equal((await owner('POST', path + '/reconnect')).statusCode, 202)
          await live.wait(frame => frame.type === 'sync' && frame.seq > homeFallback.seq)
          assert.equal(await snapshot(), null)
          await waitFor(async () => {
            const next = await generation()
            return next && next !== old && (await owner('GET', path)).json().status === 'ready'
          })
          assert.equal(await snapshot(), null)
          assert.equal((await owner('PUT', share, { enabled: false })).statusCode, 200)
          assert.equal(await snapshot(), null)
          await context.close()
        })

        fixture.accountId = randomUUID().replaceAll('-', '')
        assert.equal((await owner('PUT', path + '/credential', { credential: configuration.credential })).json().code, 'PROVIDER_CHANGED')
        assert.equal((await owner('POST', path + '/reconnect')).statusCode, 202)
        await available('incompatible')
        assert.equal((await resources())[0].id, resource.id)
      } finally {
        await context.close()
        await commands.close()
        await lifecycle.close()
        await server.close()
      }
    })

    await t.test('the Owner stages immutable widget packages and Editors can read only active versions', async () => {
      const manifest = {
        formatVersion: 2, key: 'fixture.sensor-panel', release: '1.0.0', title: 'Fixture sensor panel',
        inputs: { sensor: { capability: 'sensor.number.v1' } }, settingDefaults: { label: 'Temperature' },
        layouts: [{ footprint: '2x2', root: { type: 'stack', children: [
          { type: 'text', text: { bind: 'setting.label' }, role: 'label' }, { type: 'value', value: { bind: 'sensor.value' } },
        ] } }],
      }
      const withRoot = root => ({ ...manifest, layouts: [{ footprint: '2x2', root }] })
      const stage = (candidate, session = ownerSession, requestOrigin = origin) =>
        request('POST', '/widgets/imports', { session, payload: candidate, requestOrigin })
      const definitionCount = async () => (await setupDb.query('SELECT count(*)::int AS count FROM haku_v1.widget_definitions')).rows[0].count
      const beforeImport = await definitionCount()
      assert.equal((await stage(manifest, editorCookie)).statusCode, 403)
      assert.equal((await stage(manifest, ownerSession, 'https://wrong.test')).statusCode, 403)
      const mismatch = await stage(withRoot({ type: 'toggle', input: 'sensor', action: 'setPower', value: true }))
      assert.equal(mismatch.statusCode, 422)
      assert.equal(mismatch.json().issues[0].path, '/layouts/0/root/action')
      const invalidRoots = [
        { type: 'script', source: 'example unsupported primitive' },
        { type: 'value', value: { bind: 'sensor.isOn' } },
        { type: 'text', text: { bind: 'setting.missing' }, role: 'body' },
        { type: 'stack', children: [] },
      ]
      const tooDeep = Array.from({ length: 12 }).reduce(child => ({ type: 'stack', children: [child] }), manifest.layouts[0].root)
      invalidRoots.push(tooDeep)
      for (const root of invalidRoots) {
        assert.equal((await stage(withRoot(root))).statusCode, 422)
      }
      assert.equal((await stage({ ...manifest, inputs: { sensor: { capability: 'unknown.provider.v1' } } })).statusCode, 422)
      assert.equal((await stage({ ...manifest, layouts: [manifest.layouts[0], manifest.layouts[0]] })).statusCode, 422)
      assert.equal((await stage({ ...manifest, key: 'haku.example' })).json().code, 'RESERVED_WIDGET_KEY')
      assert.equal((await stage({ ...manifest, title: 't'.repeat(256 * 1024) })).statusCode, 413)
      assert.equal(await definitionCount(), beforeImport)

      const competing = await Promise.all([stage(manifest), stage(manifest)])
      assert.deepEqual(competing.map(response => response.statusCode).sort(), [201, 409])
      const first = competing.find(response => response.statusCode === 201).json()
      assert.match(first.digest, /^[a-f0-9]{64}$/)
      assert.deepEqual(first.package, manifest)
      assert.equal((await stage({ ...manifest, title: 'Attempt to replace the same release' })).statusCode, 409)
      const next = await stage({ ...manifest, release: '1.1.0', title: 'Next release' })
      assert.equal(next.statusCode, 201, next.body)
      const second = next.json()
      assert.equal(first.definitionId, second.definitionId)
      assert.notEqual(first.digest, second.digest)
      const path = '/widgets/' + first.definitionId + '/versions'
      assert.equal((await request('GET', path, { session: editorCookie })).statusCode, 403)
      assert.equal((await request('GET', path + '/' + first.id, { session: editorCookie })).statusCode, 404)
      const active = async () => (await request('GET', '/widgets', { session: editorCookie })).json().items
      assert.ok(!(await active()).some(definition => definition.id === first.definitionId))
      const versions = await request('GET', path, { session: ownerSession })
      assert.deepEqual(new Set(versions.json().items.map(item => item.id)), new Set([first.id, second.id]))
      assert.deepEqual((await request('GET', path + '/' + first.id, { session: ownerSession })).json(), first)
      await assert.rejects(pool.query('UPDATE haku_v1.widget_versions SET artifact = $1 WHERE id = $2', [manifest, first.id]), { code: '42501' })
      await assert.rejects(pool.query('DELETE FROM haku_v1.widget_versions WHERE id = $1', [first.id]), { code: '42501' })
      const unrelated = (await stage({ ...manifest, key: 'fixture.other-panel' })).json()
      await assert.rejects(setupDb.query('UPDATE haku_v1.widget_definitions SET active_version_id = $1 WHERE id = $2', [unrelated.id, first.definitionId]),
        { constraint: 'active_version_belongs_to_definition' })

      const activation = '/widgets/' + first.definitionId + '/active'
      assert.equal((await request('PUT', activation, {
        session: editorCookie, payload: { versionId: first.id, expectedActiveVersionId: null },
      })).statusCode, 403)
      assert.equal((await request('PUT', activation, {
        session: ownerSession, payload: { versionId: unrelated.id, expectedActiveVersionId: null },
      })).statusCode, 404)
      assert.equal((await request('PUT', activation, {
        session: ownerSession, payload: { versionId: first.id, expectedActiveVersionId: null },
      })).statusCode, 200)
      assert.deepEqual((await active()).find(definition => definition.id === first.definitionId), {
        id: first.definitionId, key: manifest.key, title: manifest.title, activeVersionId: first.id, retired: false, extension: null,
      })
      assert.deepEqual((await request('GET', path + '/' + first.id, { session: editorCookie })).json(), first)
      assert.equal((await request('GET', path + '/' + second.id, { session: editorCookie })).statusCode, 404)
    })

    await t.test('an assigned Editor publishes an active widget with a compatible Space resource', async t => {
      const owner = (method, path, payload) => request(method, path, { session: ownerSession, payload })
      const manifest = {
        formatVersion: 2, key: 'fixture.binding-panel', release: '1.0.0', title: 'Binding panel',
        inputs: { power: { capability: 'light.power.v1' } }, settingDefaults: { label: 'Light' },
        layouts: [{ footprint: '2x2', root: { type: 'toggle', input: 'power', action: 'setPower', value: { bind: 'power.isOn' } } }],
      }
      const staged = await owner('POST', '/widgets/imports', manifest)
      assert.equal(staged.statusCode, 201, staged.body)
      const widget = staged.json()
      const definitionPath = '/widgets/' + widget.definitionId
      const activate = (versionId, expectedActiveVersionId) =>
        owner('PUT', definitionPath + '/active', { versionId, expectedActiveVersionId })
      assert.equal((await activate(widget.id, randomUUID())).json().code, 'WIDGET_VERSION_CHANGED')
      assert.equal((await activate(widget.id, null)).statusCode, 200)
      const updated = (await owner('POST', '/widgets/imports', {
        ...manifest, release: '2.0.0', title: 'Update candidate', layouts: [{ ...manifest.layouts[0], footprint: '3x2' }],
      })).json()

      const firstSpace = (await owner('POST', '/spaces', { name: 'Binding room' })).json()
      const space = '/spaces/' + firstSpace.id
      assert.equal((await owner('PUT', space + '/members/' + editorId)).statusCode, 204)
      const created = await owner('POST', space + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Binding display' })
      assert.equal(created.statusCode, 201, created.body)
      const displayId = created.json().id
      const display = '/displays/' + displayId
      const before = (await owner('GET', display + '/draft')).json().configuration

      const cipher = integrationCredentialCipher(randomBytes(32))
      const integration = await inV1Transaction(pool, db => registerIntegration(db, cipher, {
        name: 'Binding fixture', kind: 'external', endpoint: 'wss://fixture.test/ws', credential: 'test-only-provider-key',
      }))
      const { generation } = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, integration.id))
      const lifecycle = createIntegrationLifecycle(pool, randomBytes(32))
      const integrationServer = createV1App(() => true, false, { pool, origin, cursorKey, integrations: lifecycle })
      t.after(async () => {
        await lifecycle.close()
        await integrationServer.close()
      })
      const providerPath = '/integrations/' + integration.id
      const provider = (method, suffix = '', session = ownerSession, payload) =>
        request(method, providerPath + suffix, { session, server: integrationServer, payload })
      const light = { key: 'light', label: 'Test light', capabilities: ['light.power.v1'] }
      const sensor = { key: 'sensor', label: 'Test sensor', capabilities: ['sensor.number.v1'] }
      assert.equal(await inV1Transaction(pool, db => replaceResourceCatalog(db, integration.id, generation, 1, [light, sensor])), true)
      const catalog = (await owner('GET', '/integrations/' + integration.id + '/resources')).json().items
      const lightId = catalog.find(item => item.label === light.label).id
      const sensorId = catalog.find(item => item.label === sensor.label).id
      const setEnabled = enabled => provider('PUT', '/resources/' + lightId + '/enabled', ownerSession, { enabled })
      // A disabled resource cannot be newly bound.
      assert.equal((await setEnabled(false)).statusCode, 200)
      let version = 0
      const instanceId = randomUUID()
      const save = async (resourceId, { cols = 2, settings = { label: 'Desk light' } } = {}) => {
        const configuration = structuredClone(before)
        configuration.pages[0].widgets = [{ id: instanceId, definitionId: widget.definitionId, settings, bindings: { power: resourceId } }]
        configuration.pages[0].layouts.landscape.placements = [{ instanceId, col: 0, row: 0, cols, rows: 2 }]
        const result = await request('PUT', display + '/draft', {
          session: editorCookie, payload: { expectedVersion: version, configuration },
        })
        assert.equal(result.statusCode, 200, result.body)
        version = result.json().version
      }
      const publish = (expectedRevisionId = null) => request('POST', display + '/publications', {
        session: editorCookie, payload: { expectedVersion: version, expectedRevisionId },
      })
      await save(lightId, { cols: 1, settings: { label: false } })
      const invalid = await publish()
      assert.equal(invalid.statusCode, 422)
      assert.deepEqual(invalid.json().issues.map(issue => issue.code).sort(),
        ['INVALID_WIDGET_SETTING', 'RESOURCE_UNAVAILABLE', 'UNSUPPORTED_FOOTPRINT'])
      await save(sensorId)
      assert.equal((await publish()).json().issues[0].code, 'INCOMPATIBLE_RESOURCE')
      assert.equal((await setEnabled(true)).statusCode, 200)
      await save(lightId)
      const published = await publish()
      assert.equal(published.statusCode, 201, published.body)
      const revision = published.json().id
      let currentRevision = revision
      const publishedDisplay = (await owner('GET', space + '/displays')).json().items.find(item => item.id === displayId)
      assert.equal(publishedDisplay.publishedAt, published.json().publishedAt)
      assert.equal(publishedDisplay.publishedControlCount, 1)
      const usage = async () => (await provider('GET', '/resources')).json().items
        .find(item => item.id === lightId).publishedWidgetCount
      assert.equal(await usage(), 1)
      assert.equal((await provider('GET', '/impact', editorCookie)).statusCode, 403)
      assert.equal((await provider('DELETE', '', editorCookie)).statusCode, 403)
      assert.deepEqual((await provider('GET', '/impact')).json(), { displayIds: [displayId], ruleIds: [], resourceCount: 2 })
      const referenced = await provider('DELETE')
      assert.equal(referenced.statusCode, 409, referenced.body)
      assert.deepEqual(referenced.json().affectedDisplayIds, [displayId])
      const { rows: [normalized] } = await setupDb.query(`
        SELECT widget.definition_id, widget.version_id, binding.input_key, binding.resource_id
        FROM haku_v1.display_revision_widgets AS widget
        JOIN haku_v1.display_revision_bindings AS binding USING (display_id, revision_id, instance_id)
        WHERE widget.display_id = $1 AND widget.revision_id = $2 AND widget.instance_id = $3
      `, [displayId, revision, instanceId])
      assert.deepEqual(normalized, { definition_id: widget.definitionId, version_id: widget.id, input_key: 'power', resource_id: lightId })
      const setPolicy = (allowDeviceControl, session = ownerSession) => provider('PUT', '/write-policy', session, { allowDeviceControl })
      const impact = async () => (await provider('GET', '/write-impact')).json().items
      const target = { instanceId, inputKey: 'power', resourceId: lightId, resourceLabel: light.label, action: 'setPower' }
      assert.equal((await provider('GET')).json().allowDeviceControl, false)
      assert.equal((await provider('GET', '/write-impact', editorCookie)).statusCode, 403)
      assert.equal((await setPolicy(true, editorCookie)).statusCode, 403)
      assert.equal((await request('GET', display + '/control-grants', { session: ownerSession })).statusCode, 404)
      assert.deepEqual(await impact(), [{ id: displayId, displayName: 'Binding display', spaceName: 'Binding room', controls: [target] }])
      assert.equal((await setPolicy(true)).json().allowDeviceControl, true)
      assert.equal((await owner('GET', display)).json().activeRevisionId, revision)

      const archived = (await owner('POST', space + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Archived control fixture' })).json()
      const archivedDisplay = '/displays/' + archived.id
      const configuration = (await owner('GET', display + '/draft')).json().configuration
      assert.equal((await owner('PUT', archivedDisplay + '/draft', { expectedVersion: 0, configuration })).statusCode, 200)
      const archivalPublication = await owner('POST', archivedDisplay + '/publications', { expectedVersion: 1, expectedRevisionId: null })
      assert.equal(archivalPublication.statusCode, 201, archivalPublication.body)
      assert.equal((await impact()).length, 2)
      assert.equal(await usage(), 2)
      assert.equal((await owner('DELETE', archivedDisplay)).statusCode, 204)
      assert.deepEqual((await impact()).map(item => item.id), [displayId])
      assert.equal(await usage(), 1)

      const readOnly = (await owner('POST', '/widgets/imports', {
        ...manifest, release: '1.1.0', layouts: [{ footprint: '2x2', root: { type: 'value', value: { bind: 'power.isOn' } } }],
      })).json()
      assert.equal((await activate(readOnly.id, widget.id)).statusCode, 200)
      assert.deepEqual(await impact(), [])
      assert.equal((await activate(widget.id, readOnly.id)).statusCode, 200)
      currentRevision = (await owner('GET', display)).json().activeRevisionId
      assert.deepEqual((await impact())[0].controls, [target])
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 2, {
        upserts: [{ ...light, capabilities: sensor.capabilities }], retiredKeys: [],
      })), true)
      assert.deepEqual(await impact(), [])
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 3, {
        upserts: [light], retiredKeys: [],
      })), true)
      assert.deepEqual((await impact())[0].controls, [target])
      await assert.rejects(pool.query('DELETE FROM haku_v1.display_revision_bindings WHERE revision_id = $1', [revision]), { code: '42501' })
      const inUse = await activate(updated.id, widget.id)
      assert.equal(inUse.statusCode, 422)
      assert.deepEqual(inUse.json().affectedDisplayIds, [displayId])
      assert.equal((await owner('DELETE', definitionPath)).json().code, 'WIDGET_IN_USE')

      // A binding the active revision already holds may stay through a republish while its resource is disabled.
      const [raced, revoked] = await Promise.all([publish(currentRevision), setEnabled(false)])
      assert.equal(raced.statusCode, 201, raced.body)
      assert.equal(revoked.statusCode, 200)
      assert.deepEqual(await impact(), [])
      const kept = await publish(raced.json().id)
      assert.equal(kept.statusCode, 201, kept.body)
      const activeRevision = kept.json().id
      assert.equal(await usage(), 1)
      assert.equal((await setEnabled(true)).statusCode, 200)
      assert.deepEqual((await impact())[0].controls, [target])
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 4, {
        upserts: [], retiredKeys: [light.key],
      })), true)
      assert.deepEqual(await impact(), [])
      assert.equal((await publish(activeRevision)).json().issues[0].code, 'RESOURCE_UNAVAILABLE')

      const publishStatic = async expectedRevisionId => {
        const staticSave = await request('PUT', display + '/draft', {
          session: editorCookie, payload: { expectedVersion: version, configuration: before },
        })
        assert.equal(staticSave.statusCode, 200, staticSave.body)
        version = staticSave.json().version
        const result = await publish(expectedRevisionId)
        assert.equal(result.statusCode, 201, result.body)
        return result.json().id
      }
      const staticRevision = await publishStatic(activeRevision)
      assert.deepEqual((await provider('GET', '/impact')).json(), { displayIds: [], ruleIds: [], resourceCount: 1 })
      const newLight = { ...light, key: 'replacement', label: 'Replacement fixture light' }
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 5, {
        upserts: [newLight], retiredKeys: [],
      })), true)
      const newCatalog = (await provider('GET', '/resources')).json().items
      const newLightId = newCatalog.find(item => item.label === newLight.label).id
      await save(newLightId)
      const [publishRace, retireRace] = await Promise.all([publish(staticRevision), provider('DELETE')])
      assert.ok([[201, 409], [422, 204]].some(([a, b]) => publishRace.statusCode === a && retireRace.statusCode === b),
        JSON.stringify([publishRace.json(), retireRace.statusCode]))
      if (publishRace.statusCode === 201) {
        await publishStatic(publishRace.json().id)
        assert.equal((await provider('DELETE')).statusCode, 204)
      }
      assert.equal((await provider('GET')).statusCode, 404)
      assert.equal((await provider('GET', '/resources')).statusCode, 404)
      assert.equal((await provider('PUT', '/enabled', ownerSession, { enabled: true })).statusCode, 404)
      assert.equal(await inV1Transaction(pool, db => applyResourceChanges(db, integration.id, generation, 6, {
        upserts: [newLight], retiredKeys: [],
      })), false)
      const { rows: [retired] } = await setupDb.query(
        'SELECT retired_at, secret_envelope, connection_generation FROM haku_v1.integrations WHERE id = $1', [integration.id],
      )
      assert.ok(retired.retired_at)
      assert.equal(retired.secret_envelope, null)
      assert.equal(retired.connection_generation, null)
      assert.equal((await owner('GET', display + '/publications/' + revision)).statusCode, 200)
      assert.deepEqual((await owner('GET', space + '/resources')).json().items.filter(item => item.integrationId === integration.id), [])
      assert.equal((await owner('DELETE', definitionPath)).statusCode, 204)
      assert.equal((await owner('GET', definitionPath + '/versions/' + widget.id)).statusCode, 200)
      assert.equal((await request('GET', definitionPath + '/versions/' + widget.id, { session: editorCookie })).statusCode, 404)
    })

    await t.test('widget upgrade and rollback republish across Spaces atomically without editing drafts', async () => {
      const owner = (method, path, payload) => request(method, path, { session: ownerSession, payload })
      const manifest = {
        formatVersion: 2, key: 'fixture.shared-caption', release: '1', title: 'First presentation',
        inputs: {}, settingDefaults: { caption: 'Default' },
        layouts: ['2x2', '3x2'].map(footprint => ({ footprint, root: { type: 'text', text: { bind: 'setting.caption' }, role: 'body' } })),
      }
      const stage = async payload => {
        const response = await owner('POST', '/widgets/imports', payload)
        assert.equal(response.statusCode, 201, response.body)
        return response.json()
      }
      const v1 = await stage(manifest)
      const v2 = await stage({ ...manifest, release: '2', title: 'Second presentation' })
      const bad = await stage({ ...manifest, release: '3', layouts: [manifest.layouts[0]] })
      const activate = (versionId, expectedActiveVersionId) => owner('PUT', '/widgets/' + v1.definitionId + '/active', { versionId, expectedActiveVersionId })
      assert.equal((await activate(v1.id, null)).statusCode, 200)

      const ids = []
      for (const name of ['Study upgrade', 'Kitchen upgrade']) {
        const space = (await owner('POST', '/spaces', { name })).json()
        const display = await owner('POST', '/spaces/' + space.id + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name })
        assert.equal(display.statusCode, 201, display.body)
        ids.push(display.json().id)
      }
      ids.sort()
      const displayPath = id => '/displays/' + id
      const readDraft = async id => (await owner('GET', displayPath(id) + '/draft')).json()
      const publish = (id, expectedVersion, expectedRevisionId) =>
        owner('POST', displayPath(id) + '/publications', { expectedVersion, expectedRevisionId })
      const initial = []
      for (const [index, id] of ids.entries()) {
        const draft = await readDraft(id)
        const configuration = structuredClone(draft.configuration)
        const instanceId = randomUUID()
        configuration.pages[0].widgets = [{ id: instanceId, definitionId: v1.definitionId, settings: { caption: 'Display ' + index }, bindings: {} }]
        configuration.pages[0].layouts.landscape.placements = [{ instanceId, col: 0, row: 0, cols: index + 2, rows: 2 }]
        const saved = await owner('PUT', displayPath(id) + '/draft', { expectedVersion: 0, configuration })
        assert.equal(saved.statusCode, 200, saved.body)
        const published = await publish(id, 1, null)
        assert.equal(published.statusCode, 201, published.body)
        initial.push(published.json())
      }
      const state = async () => (await setupDb.query(`
        SELECT display.id, display.active_revision_id, widget.version_id
        FROM haku_v1.displays AS display JOIN haku_v1.display_revision_widgets AS widget
          ON widget.display_id = display.id AND widget.revision_id = display.active_revision_id
        WHERE display.id = ANY($1::uuid[]) ORDER BY display.id
      `, [ids])).rows
      const count = async () => (await setupDb.query(
        'SELECT count(*)::int AS count FROM haku_v1.display_revisions WHERE display_id = ANY($1::uuid[])', [ids],
      )).rows[0].count
      const incompatible = await activate(bad.id, v1.id)
      assert.equal(incompatible.statusCode, 422, incompatible.body)
      assert.deepEqual(incompatible.json().affectedDisplayIds, [ids[1]])
      assert.equal(incompatible.json().issues[0].code, 'UNSUPPORTED_FOOTPRINT')
      assert.ok(incompatible.json().issues[0].path.startsWith('/displays/' + ids[1] + '/configuration'))
      assert.deepEqual((await state()).map(row => row.active_revision_id), initial.map(revision => revision.id))
      assert.equal(await count(), 2)

      // Publish and global activation can serialize in either order, with v2 active on both displays.
      const [publication, activated] = await Promise.all([publish(ids[0], 1, initial[0].id), activate(v2.id, v1.id)])
      assert.ok([201, 409].includes(publication.statusCode), publication.body)
      assert.equal(activated.statusCode, 200, activated.body)
      const upgraded = await state()
      assert.deepEqual(upgraded.map(row => row.version_id), [v2.id, v2.id])
      assert.equal(await count(), publication.statusCode === 201 ? 5 : 4)
      assert.equal((await activate(v1.id, v2.id)).statusCode, 200)
      const reverted = await state()
      assert.deepEqual(reverted.map(row => row.version_id), [v1.id, v1.id])
      for (const [index, id] of ids.entries()) {
        const draft = await readDraft(id)
        assert.equal(draft.version, 1)
        assert.deepEqual(draft.configuration, initial[index].configuration)
        assert.notEqual(draft.activeRevisionId, initial[index].id)
        assert.notEqual(draft.activeRevisionId, upgraded[index].active_revision_id)
        const history = await owner('GET', displayPath(id) + '/publications/' + initial[index].id)
        assert.deepEqual(history.json(), initial[index])
      }
    })

    await t.test('Owner audit history records authorized changes atomically and keeps bounded redacted pages', async () => {
      const read = (query = '') => request('GET', '/owner/audit' + query, { session: ownerSession })
      assert.equal((await request('GET', '/owner/audit')).statusCode, 401)
      assert.equal((await request('GET', '/owner/audit', { session: editorCookie })).statusCode, 403)
      const marker = 'Do not copy this Space label into diagnostics'
      const create = () => request('POST', '/spaces', { session: ownerSession, payload: { name: marker } })

      await setupDb.query(`
        CREATE FUNCTION haku_v1.reject_test_audit() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'Forced audit write failure'; END $$;
        CREATE TRIGGER reject_test_audit BEFORE INSERT ON haku_v1.audit_history FOR EACH ROW
        WHEN (NEW.action = 'space.create') EXECUTE FUNCTION haku_v1.reject_test_audit();
      `)
      try {
        const failed = await create()
        assert.equal(failed.statusCode, 500)
        assert.ok(!(await setupDb.query('SELECT id FROM haku_v1.spaces WHERE name = $1', [marker])).rowCount)
        assert.ok(!(await setupDb.query('SELECT id FROM haku_v1.audit_history WHERE request_id = $1', [failed.headers['x-request-id']])).rowCount)
      } finally {
        await setupDb.query('DROP TRIGGER reject_test_audit ON haku_v1.audit_history')
        await setupDb.query('DROP FUNCTION haku_v1.reject_test_audit()')
      }

      const created = await create()
      assert.equal(created.statusCode, 201, created.body)
      const page = await read('?limit=1')
      assert.equal(page.statusCode, 200, page.body)
      const { items: [entry], nextCursor } = page.json()
      assert.deepEqual(Object.keys(entry).sort(), ['action', 'actorId', 'actorType', 'at', 'id', 'requestId', 'result', 'targetIds'])
      assert.equal(entry.actorType, 'owner')
      assert.equal(entry.actorId, owner.id)
      assert.equal(entry.action, 'space.create')
      assert.equal(entry.result, 'success')
      assert.deepEqual(entry.targetIds, [created.json().id])
      assert.equal(entry.requestId, created.headers['x-request-id'])
      assert.ok(!page.body.includes(marker))
      assert.ok(!page.body.includes(password))
      const next = (await read('?limit=1&cursor=' + encodeURIComponent(nextCursor))).json()
      assert.notEqual(next.items[0].id, entry.id)
      const [id, mac] = nextCursor.split('.')
      const invalidCursor = id + '.' + (mac.startsWith('A') ? 'B' : 'A') + mac.slice(1)
      assert.equal((await read('?cursor=' + invalidCursor)).statusCode, 400)
      assert.equal((await setupDb.query(`SELECT actor_id FROM haku_v1.audit_history
        WHERE actor_type = 'editor' AND action = 'display.publish' AND actor_id = $1`, [editorId])).rowCount > 0, true)
      await assert.rejects(pool.query('UPDATE haku_v1.audit_history SET result = $1 WHERE id = $2', ['tampered', entry.id]), { code: '42501' })

      await setupDb.query("UPDATE haku_v1.audit_history SET at = now() - interval '31 days' WHERE id = $1", [entry.id])
      assert.ok(!(await read()).json().items.some(item => item.id === entry.id))
      await pruneExpiredAudit(pool)
      assert.ok(!(await setupDb.query('SELECT id FROM haku_v1.audit_history WHERE id = $1', [entry.id])).rowCount)

      await setupDb.query("SELECT setval(pg_get_serial_sequence('haku_v1.audit_history', 'sequence'), 100000)")
      assert.equal((await create()).statusCode, 201)
      assert.equal((await read()).json().items.length, 1)
    })

    await setupDb.query("UPDATE haku_v1.human_sessions SET created_at = now() - interval '2 days', last_seen_at = now() - interval '13 hours' WHERE account_id = $1", [editorId])
    assert.equal((await request('GET', '/spaces', { session: editorCookie })).statusCode, 401)
    const activeEditor = authCookie(await request('POST', '/auth/session', { payload: { username: 'Editor', password } }))
    assert.equal((await request('DELETE', '/accounts/' + editorId, { session: activeEditor })).statusCode, 403)
    const readEditor = async () => (await request('GET', '/accounts', { session: ownerSession })).json().items
      .find(item => item.id === editorId)
    const enabledEditor = await readEditor()
    assert.equal((await request('DELETE', '/accounts/' + editorId, { session: ownerSession })).statusCode, 204)
    const disabledEditor = await readEditor()
    assert.equal(disabledEditor.active, false)
    assert.ok(enabledEditor.spaceIds.length > 0)
    assert.deepEqual(disabledEditor.spaceIds, enabledEditor.spaceIds)
    assert.ok((await request('GET', '/spaces/' + enabledEditor.spaceIds[0] + '/members', { session: ownerSession })).json().items
      .every(item => item.userId !== editorId))
    assert.equal((await setupDb.query('SELECT count(*) FROM haku_v1.human_sessions WHERE account_id = $1', [editorId])).rows[0].count, '0')
    assert.equal((await request('GET', '/spaces', { session: activeEditor })).statusCode, 401)
    assert.equal((await request('POST', '/auth/session', { payload: { username: 'Editor', password } })).statusCode, 401)
    await setupDb.query("UPDATE haku_v1.human_sessions SET created_at = now() - interval '8 days', last_seen_at = now() - interval '7 days', expires_at = now() - interval '1 day' WHERE account_id = $1", [owner.id])
    assert.equal((await request('GET', '/spaces', { session: ownerSession })).statusCode, 401)
    const renewed = authCookie(await request('POST', '/auth/session', { payload: { username: 'homeowner', password } }))
    assert.equal((await request('DELETE', '/auth/session', { session: renewed })).statusCode, 204)
    assert.equal((await request('GET', '/auth/sessions', { session: renewed })).statusCode, 401)

    let currentOwnerPassword = password
    await t.test('password changes race safely and revoke every current session', async () => {
      const options = { payload: { username: 'HomeOwner', password } }
      const one = authCookie(await request('POST', '/auth/session', options))
      const two = authCookie(await request('POST', '/auth/session', options))
      const change = (session, currentPassword, newPassword, requestOrigin = origin) =>
        request('PUT', '/auth/password', { session, payload: { currentPassword, newPassword }, requestOrigin })
      assert.equal((await change(one, password, 'first-replacement-password', 'https://wrong.test')).statusCode, 403)
      assert.equal((await change(one, 'wrong-password', 'first-replacement-password')).statusCode, 401)
      const replacements = ['first-replacement-password', 'second-replacement-password']
      const results = await Promise.all([change(one, password, replacements[0]), change(two, password, replacements[1])])
      assert.equal(results.filter(response => response.statusCode === 204).length, 1)
      assert.ok(results.every(response => [204, 401, 409].includes(response.statusCode)))
      assert.equal((await request('GET', '/auth/sessions', { session: one })).statusCode, 401)
      assert.equal((await request('GET', '/auth/sessions', { session: two })).statusCode, 401)
      assert.equal((await request('POST', '/auth/session', options)).statusCode, 401)
      const newPassword = replacements[results.findIndex(response => response.statusCode === 204)]
      assert.equal((await request('POST', '/auth/session', { payload: { username: 'HomeOwner', password: newPassword } })).statusCode, 200)
      currentOwnerPassword = newPassword
    })

    await t.test('OIDC links existing accounts, validates the callback, and leaves local fallback available', async () => {
      const issuer = fakeOidcIssuer()
      const makeServer = (serveStudio = false) => createV1App(() => true, false, {
        pool, origin, cursorKey, oidc: issuer.settings, oidcFetch: issuer.providerFetch, serveStudio,
      })
      let server = makeServer()
      const call = (method, path, options = {}) => request(method, path, { ...options, server })
      const local = () => call('POST', '/auth/session', { payload: { username: 'HomeOwner', password: currentOwnerPassword } })
      const cookieNamed = (response, name) => [response.headers['set-cookie']].flat()
        .find(value => value?.startsWith(name + '='))?.split(';')[0]
      try {
        assert.equal((await call('GET', '/auth/state')).json().oidcAvailable, true)
        let localCookie = authCookie(await local())
        const linkPayload = { intent: 'link', password: currentOwnerPassword }
        assert.equal((await call('POST', '/auth/oidc/start', { payload: linkPayload })).statusCode, 401)
        assert.equal((await call('POST', '/auth/oidc/start', { session: localCookie, payload: { ...linkPayload, password: 'wrong' } })).statusCode, 401)

        const complete = async (intent, override = {}, includeLocal = true, remoteAddress) => {
          const start = await call('POST', '/auth/oidc/start', {
            session: intent === 'link' ? localCookie : undefined,
            payload: intent === 'link' ? linkPayload : { intent },
            remoteAddress,
          })
          assert.equal(start.statusCode, 200, start.body)
          const challengeCookie = cookieNamed(start, 'haku_oidc_challenge')
          assert.ok(challengeCookie)
          const browser = intent === 'link' && includeLocal ? localCookie + '; ' + challengeCookie : challengeCookie
          const path = issuer.callback(start.json().redirectUrl, override)
          const response = await call('GET', path, { session: browser, remoteAddress })
          return { response, path, browser }
        }

        assert.equal((await complete('link', { wrongState: true })).response.statusCode, 401)
        assert.equal((await complete('link', { wrongNonce: true })).response.statusCode, 401)
        assert.equal((await complete('link', { wrongSignature: true }, true, '192.0.2.10')).response.statusCode, 401)
        assert.equal((await complete('link', {}, false)).response.statusCode, 401)
        assert.equal((await complete('sign-in')).response.statusCode, 401)
        const linked = await complete('link')
        assert.equal(linked.response.statusCode, 303, linked.response.body)
        assert.equal((await call('GET', '/auth/state', { session: localCookie })).json().account.oidcLinked, true)
        assert.equal((await call('GET', linked.path, { session: linked.browser })).statusCode, 401)
        const oidcLogin = (await complete('sign-in')).response
        assert.equal(oidcLogin.statusCode, 303, oidcLogin.body)
        const oidcCookie = cookieNamed(oidcLogin, 'haku_session')
        assert.equal((await call('GET', '/auth/state', { session: oidcCookie })).json().account.id, owner.id)

        issuer.setOffline(true)
        assert.equal((await call('POST', '/auth/oidc/start', { payload: { intent: 'sign-in' } })).statusCode, 503)
        assert.equal((await local()).statusCode, 200)
        issuer.setOffline(false)
        assert.equal((await call('POST', '/auth/oidc/unlink', { session: oidcCookie, payload: { password: currentOwnerPassword } })).statusCode, 204)
        assert.equal((await call('GET', '/auth/sessions', { session: localCookie })).statusCode, 401)
        assert.equal((await call('GET', '/auth/sessions', { session: oidcCookie })).statusCode, 401)
        assert.equal((await complete('sign-in', { subject: 'external-unlinked-account' })).response.statusCode, 401)
        const { rows: [storedIdentities] } = await setupDb.query('SELECT count(*) FROM haku_v1.oidc_identities')
        assert.equal(storedIdentities.count, '0')

        await server.close()
        server = makeServer(true)
        localCookie = authCookie(await local())
        const completedInStudio = await complete('link')
        assert.equal(completedInStudio.response.statusCode, 303)
        assert.equal(completedInStudio.response.headers.location, '/studio/?oidc=linked')
        const replayInStudio = await call('GET', completedInStudio.path, { session: completedInStudio.browser })
        assert.equal(replayInStudio.statusCode, 303)
        assert.equal(replayInStudio.headers.location, '/studio/?oidc=failed')
        assert.equal(cookieNamed(replayInStudio, 'haku_session'), undefined)
        const signInStudio = (await complete('sign-in')).response
        assert.equal(signInStudio.statusCode, 303)
        assert.equal(signInStudio.headers.location, '/studio/')
        assert.ok(cookieNamed(signInStudio, 'haku_session'))
      } finally { await server.close() }
    })

    for (let attempt = 0; attempt < 8; attempt++) {
      assert.equal((await request('POST', '/auth/session', { payload: { username: 'limited', password } })).statusCode, 401)
    }
    const limited = await request('POST', '/auth/session', { payload: { username: 'limited', password } })
    assert.equal(limited.statusCode, 429)
    assert.equal(limited.headers['retry-after'], '60')
  } finally {
    await Promise.all([expiredApp.close(), app.close()])
    await pool.end()
    // pg can finish ending the pool before its idle sockets finish disconnecting.
    // The forced database drop must wait for those clients to leave.
    await Promise.all([...poolConnections].map(client => once(client, 'end')))
    await setupDb.end()
  }
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../src/app.ts'
import { connectDatabase, migrate } from '../src/db.ts'

const databaseUrl = process.env.HAKU_TEST_DATABASE_URL
const origin = 'http://127.0.0.1:3000'
const studio = '/api/v1/studio'
const displayApi = '/api/v1/display'
const cookie = (response) => response.headers['set-cookie'].split(';')[0]

test('PostgreSQL owner, publication races, pairing lifecycle, and exact control grants', { skip: !databaseUrl }, async (t) => {
  const database = connectDatabase(databaseUrl)
  const schema = `test_${randomUUID().replaceAll('-', '')}`
  await database.query(`CREATE SCHEMA ${schema}`)
  const scoped = new URL(databaseUrl)
  scoped.searchParams.set('options', `-c search_path=${schema}`)
  const pool = connectDatabase(scoped.href)
  t.after(async () => {
    await pool.end()
    await database.query(`DROP SCHEMA ${schema} CASCADE`)
    await database.end()
  })
  await migrate(pool)
  await migrate(pool)
  const { app, setupCode } = await createApp({ pool, origin, fixture: true, serveFrontend: false })
  t.after(() => app.close())
  const request = (method, url, payload, session, from = origin) => app.inject({ method, url, payload, headers: { origin: from, ...(session ? { cookie: session } : {}) } })
  const errorCode = (response) => response.json().error.code

  assert.equal((await request('GET', studio + '/displays')).statusCode, 401)
  assert.equal((await request('POST', studio + '/auth/setup', { code: setupCode, username: 'owner', password: 'a-local-test-password' }, undefined, 'https://wrong.example')).statusCode, 403)
  const setup = await request('POST', studio + '/auth/setup', { code: setupCode, username: 'owner', password: 'a-local-test-password' })
  assert.equal(setup.statusCode, 201, setup.body)
  const owner = cookie(setup)
  assert.equal((await request('POST', studio + '/auth/setup', { code: setupCode, username: 'owner', password: 'a-local-test-password' })).statusCode, 403)
  const signIn = await request('POST', studio + '/auth/sign-in', { username: 'owner', password: 'a-local-test-password' })
  assert.equal(signIn.statusCode, 200)

  const created = await request('POST', studio + '/displays', { name: 'Kitchen' }, owner)
  assert.equal(created.statusCode, 201, created.body)
  const displayId = created.json().id
  const url = `${studio}/displays/${displayId}`
  const initial = (await request('GET', url + '/draft', undefined, owner)).json()
  const instanceId = randomUUID()
  const page = initial.config.pages[0]
  page.widgets.push({ id: instanceId, definitionId: 'builtin.light', settings: { label: 'Lamp' }, bindings: { light: null } })
  const save = (expectedDraftVersion) => request('PUT', url + '/draft', { expectedDraftVersion, config: initial.config }, owner)
  const publish = (expectedDraftVersion, expectedActiveRevisionId) => request('POST', url + '/publish', { expectedDraftVersion, expectedActiveRevisionId }, owner)
  assert.equal((await save(0)).statusCode, 200)
  assert.equal(errorCode(await save(0)), 'DRAFT_CHANGED')
  assert.equal(errorCode(await publish(1, null)), 'INVALID_PUBLICATION')
  page.widgets[0].bindings.light = 'fixture-light'
  page.layouts.landscape.placements.push({ instanceId, col: 7, row: 3, cols: 2, rows: 2 })
  assert.equal((await save(1)).statusCode, 200)
  const race = await Promise.all([publish(2, null), publish(2, null)])
  const first = race.find((response) => response.statusCode === 201)
  assert.ok(first, race.map((response) => response.body).join('\n'))
  assert.equal(errorCode(race.find((response) => response !== first)), 'REVISION_CHANGED')
  const { revisionId } = first.json()

  const pairingLink = async () => {
    const result = await request('POST', url + '/pairing-links', {}, owner)
    assert.equal(result.statusCode, 201, result.body)
    const { url: link, launchUrl, qrSvg } = result.json()
    assert.equal(launchUrl, `${origin}/display/${displayId}`)
    assert.ok(qrSvg.includes('<svg'))
    return new URLSearchParams(new URL(link).hash.slice(1)).get('pair')
  }
  const redeem = (token) => request('POST', '/api/v1/pairings/redeem', { displayId, token })
  const token = await pairingLink()
  const paired = await redeem(token)
  assert.equal(paired.statusCode, 201, paired.body)
  assert.equal(errorCode(await redeem(token)), 'INVALID_PAIRING_LINK')
  const kiosk = cookie(paired)
  assert.equal((await request('GET', studio + '/displays', undefined, kiosk)).statusCode, 401)
  assert.equal((await request('GET', displayApi + '/session', undefined, owner)).statusCode, 401)
  const config = await request('GET', displayApi + `/config?revisionId=${revisionId}`, undefined, kiosk)
  assert.deepEqual(config.json().config.pages[0].layouts.landscape.placements, page.layouts.landscape.placements)

  const power = (currentRevision, commandId = randomUUID(), isOn = true, session = kiosk) => request('POST', displayApi + '/commands', {
    commandId, revisionId: currentRevision, instanceId, action: 'setPower', args: { isOn },
  }, session)
  const grant = (expectedActiveRevisionId, resourceId) => request('PUT', url + `/control-grants/${instanceId}`, {
    expectedActiveRevisionId, resourceId, action: 'setPower', enabled: true,
  }, owner)
  assert.equal(errorCode(await power(revisionId)), 'CONTROL_DENIED')
  assert.equal(errorCode(await grant(revisionId, 'fixture-light-2')), 'BINDING_CHANGED')
  assert.equal((await grant(revisionId, 'fixture-light')).statusCode, 204)
  const commandId = randomUUID()
  assert.equal((await power(revisionId, commandId)).statusCode, 202)
  assert.equal((await power(revisionId, commandId)).statusCode, 202)
  assert.equal(errorCode(await power(revisionId, commandId, false)), 'COMMAND_ID_REUSED')

  page.layouts.landscape.placements[0].row = 5
  assert.equal((await save(2)).statusCode, 200)
  assert.equal(errorCode(await publish(3, revisionId)), 'INVALID_PUBLICATION')
  assert.equal((await request('GET', displayApi + '/session', undefined, kiosk)).json().activeRevisionId, revisionId)
  page.layouts.landscape.placements[0].row = 3
  page.widgets[0].bindings.light = 'fixture-light-2'
  assert.equal((await save(3)).statusCode, 200)
  const rebound = (await publish(4, revisionId)).json().revisionId
  assert.equal(errorCode(await power(revisionId)), 'REVISION_CHANGED')
  assert.equal(errorCode(await power(rebound)), 'CONTROL_DENIED')
  page.widgets[0].bindings.light = 'fixture-light'
  assert.equal((await save(4)).statusCode, 200)
  const restored = (await publish(5, rebound)).json().revisionId
  assert.equal(errorCode(await power(restored)), 'CONTROL_DENIED')

  const replacementToken = await pairingLink()
  assert.equal((await request('GET', displayApi + '/session', undefined, kiosk)).statusCode, 200)
  const replacement = await redeem(replacementToken)
  assert.equal(replacement.statusCode, 201, replacement.body)
  assert.equal(errorCode(await request('GET', displayApi + '/session', undefined, kiosk)), 'PAIRING_REVOKED')
  const newKiosk = cookie(replacement)
  assert.equal((await request('GET', displayApi + '/session', undefined, newKiosk)).json().activeRevisionId, restored)
  await request('DELETE', url + `/pairings/${replacement.json().pairingId}`, undefined, owner)
  assert.equal(errorCode(await power(restored, undefined, true, newKiosk)), 'PAIRING_REVOKED')
})

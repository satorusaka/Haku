// Haku's log (HAK-757): what it says, what it leaves out, how long it stays, and who may download it.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { createLogs, createScrubber, logLevel, readableLine } from '../src/v1/logs.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { V1Problem } from '../src/v1/problem.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const quiet = { write() {} }
async function folder(t) {
  const path = await mkdtemp(join(tmpdir(), 'haku-logs-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}
const all = async logs => (await Array.fromAsync(logs.lines())).map(line => JSON.parse(line))

test('the log survives a restart, and goes after 7 days or 20 MB', async t => {
  const directory = join(await folder(t), 'logs')
  let at = Date.parse('2026-12-20T10:00:00Z')
  const open = options => createLogs({ directory, out: quiet, now: () => at, ...options })
  const first = open()
  first.log.info('Before the restart')
  first.close()
  const second = open()
  second.log.info('After the restart')
  assert.deepEqual((await all(second)).map(({ msg }) => msg), ['Before the restart', 'After the restart'])
  assert.equal((await readdir(directory)).length, 1)
  at += 6 * 24 * 3600_000
  second.log.info('Six days later')
  assert.equal((await all(second)).length, 3)
  at += 24 * 3600_000
  second.log.info('A week later')
  assert.deepEqual((await all(second)).map(({ msg }) => msg), ['Six days later', 'A week later'])
  second.close()

  const small = open({ keepBytes: 4000, fileBytes: 1000 })
  for (let index = 0; index < 100; index++) {
    at += 1000
    small.log.info({ index }, 'x'.repeat(100))
    for await (const _ of small.lines());
  }
  const kept = await all(small)
  assert.equal(kept.at(-1).index, 99)
  let size = 0
  for (const name of await readdir(directory)) size += (await readFile(join(directory, name))).length
  assert.ok(size <= 4200, `${size} bytes`)
  small.close()
})

test('a folder it can’t write to doesn’t stop Haku or lose the lines so far', async t => {
  const file = join(await folder(t), 'file')
  await writeFile(file, '')
  const logs = createLogs({ directory: join(file, 'logs'), out: quiet })
  logs.log.info('Still here')
  await all(logs)
  assert.deepEqual((await all(logs)).map(({ msg }) => msg.slice(0, 10)), ['Still here', 'Haku can’t'])
  logs.close()
})

test('secrets never reach the log', async () => {
  const seen = []
  const secret = 'an/encryption+key"with=quotes'
  const logs = createLogs({ secrets: [secret, undefined], out: { write: line => seen.push(line) } })
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sentinelsignature'
  logs.log.warn({ err: Object.assign(new Error(`refused ${secret}`, { cause: new Error(`GET https://bob:sentinel1@nas.lan/a?api_key=sentinel2#sentinel3 failed`) }), { code: '23505', detail: 'Key (name)=(sentinel4) already exists.', where: 'sentinel5' }) }, 'Failed')
  logs.log.info(`Authorization: Bearer sentinel6-abc, ${jwt}, token=sentinel7, {"password":"sentinel8"}, access_token: sentinel9`)
  const text = seen.join('') + (await Array.fromAsync(logs.lines())).join('')
  assert.doesNotMatch(text, /sentinel|encryption\+key/)
  assert.match(text, /23505/)
  assert.match(text, /https:\/\/•••@nas\.lan\/a/)
  // What helps someone find a fault stays.
  const plain = 'connect ECONNREFUSED 192.168.1.5:8123 at file:///app/apps/server/src/v1/main.ts:12:5, the token was refused'
  assert.equal(createScrubber(['x'])(plain), plain)
  logs.close()
})

test('a line reads as text, and one cut short by a crash is left out', () => {
  const line = JSON.stringify({ level: 40, time: Date.parse('2026-12-27T12:00:00Z'), integrationId: 'a', module: 'photos', msg: 'Integration stopped', status: 'offline', problem: 'No answer.', err: { message: 'x', stack: 'Error: x\n    at y', code: 'E1' } })
  const names = new Map([['a', 'Holiday photos']])
  assert.equal(readableLine(line, names), '2026-12-27T12:00:00.000Z WARN  [Holiday photos] Integration stopped module=photos status=offline problem="No answer."\n    Error: x\n        at y (E1)\n')
  assert.equal(readableLine(line, names, 'b'), undefined)
  assert.equal(readableLine(line.slice(0, 40), names), undefined)
})

test('HAKU_LOG_LEVEL is info unless set, and a wrong one says what to do', () => {
  assert.deepEqual([logLevel(undefined), logLevel(''), logLevel(' DEBUG ')], ['info', 'info', 'debug'])
  assert.throws(() => logLevel('loud'), /HAKU_LOG_LEVEL must be one of/)
})

test('a failed request is logged with its cause and route, a normal one only with debug', async t => {
  const logs = createLogs({ out: quiet })
  const app = createV1App(() => true, logs.log)
  t.after(async () => { await app.close(); logs.close() })
  app.get('/things/:id', async request => {
    if (request.params.id === 'broken') throw new Error('The cause')
    if (request.params.id === 'busy') throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    return {}
  })
  for (const id of ['fine', 'broken', 'busy']) await app.inject({ url: `/things/${id}?token=sentinel` })
  const lines = await all(logs)
  assert.deepEqual(lines.map(({ level, msg, route, status, err }) => [level, msg, route, status, err?.message]),
    [[50, 'Request failed', '/things/:id', undefined, 'The cause'], [40, 'Request failed', '/things/:id', 503, undefined]])
  assert.match(lines[0].err.stack, /v1-logs\.test\.mjs/)
  assert.doesNotMatch(JSON.stringify(lines), /sentinel|\/things\/b/)
})

test('only the Owner downloads the log, whole or for one integration', { skip: !database }, async t => {
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  const name = `haku_logs_${randomBytes(6).toString('hex')}`
  await admin.query(`CREATE DATABASE ${name}`)
  const url = new URL(database)
  url.pathname = `/${name}`
  const role = `${name}_app`
  const password = randomBytes(12).toString('hex')
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`)
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  const pool = new pg.Pool({ connectionString: url.href })
  const logs = createLogs({ out: quiet })
  const code = opaqueToken()
  const origin = 'https://haku.test'
  const app = createV1App(() => true, logs.log, { pool, origin, cursorKey: randomBytes(32), logs, serverVersion: '9.9.9', setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  t.after(async () => {
    await app.close()
    logs.close()
    await pool.end()
    await dropTestDatabase(admin, name, role)
    await admin.end()
  })
  const call = (method, path, cookie, payload) => app.inject({ method, url: `/api/v1${path}`, payload, headers: { origin, 'x-haku-widget-format': '1', ...cookie ? { cookie } : {} } })
  const created = await call('POST', '/auth/bootstrap', undefined, { code, username: 'Owner', password: 'a-long-enough-password' })
  assert.equal(created.statusCode, 201, created.body)
  const cookie = created.headers['set-cookie'].split(';')[0]
  assert.equal((await call('GET', '/owner/logs')).statusCode, 401)
  const id = randomUUID()
  await pool.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, status)
    VALUES ($1, 'Holiday photos', 'extension', 'haku-runtime://haku.immich', 'v1.sealed', 'ready')`, [id])
  logs.log.warn({ integrationId: id }, 'About this one')
  logs.log.info('About Haku')
  const whole = await call('GET', '/owner/logs', cookie)
  assert.equal(whole.statusCode, 200)
  assert.match(whole.headers['content-disposition'], /^attachment; filename="haku-logs-\d{4}-\d{2}-\d{2}\.txt"$/)
  assert.match(whole.body, /^Haku: 9\.9\.9\n/)
  assert.match(whole.body, /Integrations:\n(?:  .+\n)*  Holiday photos: ready\n[^]*WARN  \[Holiday photos\] About this one\n/)
  assert.match(whole.body, /INFO  About Haku\n/)
  assert.doesNotMatch(whole.body, /haku\.test/)
  const one = await call('GET', `/owner/logs?integrationId=${id}`, cookie)
  assert.match(one.body, /About this one/)
  assert.doesNotMatch(one.body, /About Haku/)
  assert.equal((await call('GET', `/owner/logs?integrationId=${randomUUID()}`, cookie)).statusCode, 404)
  assert.equal((await call('GET', '/owner/logs?integrationId=x', cookie)).statusCode, 400)
})

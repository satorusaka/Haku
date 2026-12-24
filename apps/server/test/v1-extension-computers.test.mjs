// `haku dev --server` (HAK-619): a computer the Owner let in with a code installs one extension's test builds and reads
// how they run. New access still waits for the Owner.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import {
  v1ExtensionComputerBuildSchema, v1ExtensionComputerFoundSchema, v1ExtensionComputerListSchema, v1ExtensionComputerRequestedSchema,
  v1ExtensionComputerStatusSchema, v1ExtensionTestBuildCheckSchema, v1NotificationFeedSchema,
} from '@haku/contracts'
import { packExtensionFile } from '@haku/extension-host/extension-file'
import { sha256 } from '@haku/extension-host/release'
import { moduleWriting, options, release, repository, server, widget } from '../test-support/unpublished-extensions.mjs'

const base = '/extensions/computers'
const about = { name: 'macbook-pro', os: 'macOS', extension: { id: 'example.buses', title: 'Buses', repository } }
const digest = files => sha256(files.get('haku-extension.json'))
const network = [{ host: 'api.example-transit.net', purpose: 'Arrivals' }]

async function setup(t) {
  const haku = await server(t)
  /** A computer's request: its token, and no session. */
  async function as(token, method, path, payload, status, type) {
    const response = await haku.send(method, base + path, payload, { cookie: '', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(type ? haku.octets : {}) })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.body ? response.json() : undefined
  }
  const ask = async (input = about, status = 201) => {
    const answer = await as(undefined, 'POST', '', input, status)
    return status === 201 ? v1ExtensionComputerRequestedSchema.parse(answer) : answer
  }
  async function connect(input) {
    const { token, code } = await ask(input)
    await haku.call('POST', base + '/approve', { code }, 204)
    return {
      token,
      status: async () => v1ExtensionComputerStatusSchema.parse(await as(token, 'GET', '/current', undefined, 200)),
      async build(files, status = 201) {
        const answer = await as(token, 'POST', '/current/builds', packExtensionFile(files), status, true)
        return status < 300 ? v1ExtensionComputerBuildSchema.parse(answer) : answer
      },
    }
  }
  const computers = async () => v1ExtensionComputerListSchema.parse(await haku.call('GET', base)).items
  const allow = async files => {
    const [{ id }] = await computers()
    return haku.call('POST', `${base}/${id}/build`, { manifestDigest: digest(files) }, 201)
  }
  return { ...haku, as, ask, connect, computers, allow }
}

test('a computer is let in by its code, for one extension, until it is removed', options, async t => {
  const { as, ask, call, computers, connect, developer, rows, send } = await setup(t)
  assert.equal((await ask(about, 409)).code, 'DEVELOPER_MODE_OFF')
  await developer()
  const { token, code } = await ask()
  assert.equal((await rows('SELECT token_digest FROM haku_v1.extension_computers'))[0].token_digest.includes(token), false)
  assert.equal(v1ExtensionComputerStatusSchema.parse(await as(token, 'GET', '/current', undefined, 200)).state, 'unapproved')
  assert.equal((await as(token, 'POST', '/current/builds', packExtensionFile(release()), 401, true)).code, 'COMPUTER_NOT_CONNECTED')
  assert.deepEqual(await computers(), [])

  // Only the Owner looks a code up or lets it in; the computer can't approve itself.
  for (const path of ['/lookup', '/approve']) assert.equal((await send('POST', base + path, { code }, { cookie: '', authorization: 'Bearer ' + token })).statusCode, 401)
  await call('POST', base + '/lookup', { code: code === '222222' ? '333333' : '222222' }, 404)
  const found = v1ExtensionComputerFoundSchema.parse(await call('POST', base + '/lookup', { code }))
  assert.deepEqual([found.name, found.os, found.extension], [about.name, about.os, about.extension])
  await call('POST', base + '/approve', { code }, 204)
  await call('POST', base + '/approve', { code }, 404)
  assert.equal((await as(token, 'GET', '/current', undefined, 200)).state, 'connected')
  assert.deepEqual((await computers()).map(({ name, live, waiting }) => ({ name, live, waiting })), [{ name: 'macbook-pro', live: true, waiting: null }])

  const trains = release({ id: 'example.trains', capabilities: [], widgets: [{
    formatVersion: 1, kind: 'widget', key: 'example.trains.next', release: '1.0.0', title: 'Trains', inputs: {}, settings: {},
    layouts: [{ footprint: '2x2', root: { type: 'text', text: 'Trains' } }],
  }] })
  // Its token opens nothing else.
  for (const [method, path] of [['GET', '/extensions/installed'], ['GET', '/integrations'], ['GET', base], ['PUT', '/extensions/developer-mode']]) {
    assert.equal((await send(method, path, method === 'PUT' ? { enabled: true } : undefined, { cookie: '', authorization: 'Bearer ' + token })).statusCode, 401, path)
  }
  assert.equal((await as(token, 'POST', '/current/builds', packExtensionFile(trains), 409, true)).code, 'COMPUTER_EXTENSION_CHANGED')
  assert.equal((await as(token, 'POST', '/current/builds', packExtensionFile(release({ from: 'someone/else' })), 409, true)).code, 'COMPUTER_EXTENSION_CHANGED')

  // The same computer asking again takes its earlier place.
  const again = await connect()
  await as(token, 'GET', '/current', undefined, 401)
  const [only, ...others] = await computers()
  assert.equal(others.length, 0)
  await call('DELETE', `${base}/${only.id}`, undefined, 204)
  await call('DELETE', `${base}/${only.id}`, undefined, 404)
  assert.equal((await as(again.token, 'GET', '/current', undefined, 401)).code, 'COMPUTER_NOT_CONNECTED')
})

test('codes and unused computers lapse, and only so many ask at once', options, async t => {
  const { as, ask, call, connect, developer, pool } = await setup(t)
  await developer()
  const { token, code } = await ask()
  await pool.query("UPDATE haku_v1.extension_computers SET code_expires_at = statement_timestamp() - interval '1 second'")
  await as(token, 'GET', '/current', undefined, 401)
  await call('POST', base + '/approve', { code }, 404)
  const mac = await connect()
  await pool.query("UPDATE haku_v1.extension_computers SET last_used_at = statement_timestamp() - interval '31 days' WHERE approved_at IS NOT NULL")
  await as(mac.token, 'GET', '/current', undefined, 401)
  for (let count = 2; count < 10; count++) await ask()
  assert.equal((await ask(about, 429)).code, 'TRY_LATER')
})

test('builds install at once, except the first and those that want new access', options, async t => {
  const { allow, as, call, check, computers, connect, developer, list, rows, upload } = await setup(t)
  await developer()
  const mac = await connect()
  const first = release({ module: moduleWriting('one') })
  const waiting = await mac.build(first, 202)
  assert.deepEqual([waiting.state, waiting.first, waiting.version, waiting.access.length], ['waiting', true, '1.0.0', 1])
  assert.deepEqual(await list(), [])
  assert.deepEqual((await mac.status()).waiting, (await computers())[0].waiting)

  // The Owner sees what a file would show, and allows exactly that build.
  const [{ id }] = await computers()
  assert.equal(v1ExtensionTestBuildCheckSchema.parse(await call('GET', `${base}/${id}/build`)).manifestDigest, digest(first))
  const newer = release({ module: moduleWriting('two') })
  await mac.build(newer, 202)
  assert.equal((await call('POST', `${base}/${id}/build`, { manifestDigest: digest(first) }, 409)).code, 'EXTENSION_RELEASE_CHANGED')
  await as(mac.token, 'POST', `/${id}/build`, { manifestDigest: digest(newer) }, 401)
  const installed = await allow(newer)
  assert.deepEqual([installed.extension.testBuild.computer, installed.extension.testBuild.file], ['macbook-pro', 'example.buses-1.0.0.haku'])
  await call('GET', `${base}/${id}/build`, undefined, 404)
  assert.deepEqual([(await mac.status()).running, (await mac.status()).waiting], [digest(newer), null])

  // From now on a save shows at once.
  const third = release({ module: moduleWriting('three') })
  assert.equal((await mac.build(third)).state, 'installed')
  assert.equal((await list())[0].manifestDigest, digest(third))

  // More access waits, while the build before it keeps running; a newer save without it replaces it.
  const wider = release({ module: moduleWriting('four'), runtime: { network } })
  const held = await mac.build(wider, 202)
  assert.deepEqual([held.first, held.access], [false, ['Connects to api.example-transit.net']])
  assert.equal((await list())[0].manifestDigest, digest(third))
  await mac.build(release({ module: moduleWriting('five') }))
  assert.equal((await computers())[0].waiting, null)

  // One the server can't take is refused with its reason, waiting or not.
  assert.equal((await mac.build(release({ widgets: [{ ...widget(), layouts: [] }] }), 422)).code, 'INVALID_EXTENSION_ARTIFACT')

  // A file from Studio says it came from no computer.
  await upload(release())
  assert.equal((await list())[0].testBuild.computer, null)
  assert.equal((await check(release())).replaces.testBuild, true)

  // One line for each session and none for its builds; the ones the Owner allowed or uploaded keep theirs.
  await as(mac.token, 'POST', '/current/stop', undefined, 204)
  assert.equal((await computers())[0].live, false)
  assert.deepEqual((await rows("SELECT action FROM haku_v1.audit_history WHERE action LIKE 'extension.%' ORDER BY sequence")).map(row => row.action),
    ['extension.developer-mode', 'extension.computer.add', 'extension.live.start', 'extension.test-build', 'extension.test-build', 'extension.live.end'])
})

test('a build after going back to the published version waits for the Owner again', options, async t => {
  const { allow, call, connect, developer, github, installPublished } = await setup(t)
  github.publish('1.0.0')
  const { id } = await installPublished('1.0.0')
  await developer()
  const mac = await connect()
  const build = release({ widgets: [widget({ label: 'Changed' })] })
  assert.deepEqual((await mac.build(build, 202)).access, [], 'It replaces the published version, so the Owner decides even with nothing to allow.')
  await allow(build)
  assert.equal((await mac.build(release({ widgets: [widget({ label: 'Again' })] }))).state, 'installed')
  await call('POST', `/extensions/installed/${id}/rollback`, { expectedVersion: '1.0.0' })
  assert.equal((await mac.build(build, 202)).first, true)
})

test('the computer reads its log, what Haku refused and why the module stopped', options, async t => {
  const { allow, call, connect, developer, list, until } = await setup(t)
  await developer()
  const mac = await connect()
  const reports = value => moduleWriting('x').replace('count: 3', `count: ${value}`)
  const good = release({ module: reports(3) })
  await mac.build(good, 202)
  await allow(good)
  const [{ id }] = await list()
  await call('POST', '/integrations', { name: 'Buses', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: id, settings: { accountKey: 'secret-key' } }, 201)
  await until(async () => (await mac.status()).connections[0].status === 'ready')

  await mac.build(release({ module: reports(12) }))
  await until(async () => (await mac.status()).connections[0].logs.some(line => line.message.startsWith('Report refused')))
  const status = await mac.status()
  assert.match(status.connections[0].logs.find(line => line.message.startsWith('Report refused')).message, /^Report refused: example\.buses\.arrivals\.v1 for stop at count: /)
  assert.equal(JSON.stringify(status).includes('secret-key'), false)

  await mac.build(release({ module: 'throw new Error("No timetable")' }))
  await until(async () => /No timetable/.test((await mac.status()).connections[0].problem ?? ''))
  // The next good save clears it.
  await mac.build(release({ module: reports(4) }))
  await until(async () => {
    const [connection] = (await mac.status()).connections
    return connection.status === 'ready' && connection.problem === null && connection.startedAt !== null
  })
})

test('a session ends by itself, and with Developer mode', options, async t => {
  const { as, computers, connect, developer, rows, until } = await setup(t)
  await developer()
  const mac = await connect()
  await mac.status()
  await mac.build(release(), 202)
  await developer(false)
  assert.deepEqual((await computers()).map(({ live, waiting }) => [live, waiting]), [[false, null]])
  assert.equal((await as(mac.token, 'GET', '/current', undefined, 409)).code, 'DEVELOPER_MODE_OFF')
  await developer()
  await mac.status()
  assert.equal((await computers())[0].live, true)
  // Sixteen seconds without a word; the check runs every five.
  const now = Date.now
  mock.method(Date, 'now', () => now() + 16_000)
  t.after(() => mock.restoreAll())
  const lines = async () => (await rows("SELECT action FROM haku_v1.audit_history WHERE action LIKE 'extension.live.%' ORDER BY sequence")).map(row => row.action.slice(15))
  await until(async () => (await lines()).length === 4)
  assert.deepEqual(await lines(), ['start', 'end', 'start', 'end'])
  assert.equal((await computers())[0].live, false)
})

test('the Owner is told about a build that waits, once for the same ask', options, async t => {
  const { allow, call, connect, developer } = await setup(t)
  const tray = async () => v1NotificationFeedSchema.parse(await call('GET', '/notifications')).items.filter(item => item.kind === 'extensionBuildWaiting')
  await developer()
  const mac = await connect()
  assert.deepEqual(await tray(), [])
  await mac.build(release({ module: moduleWriting('one') }), 202)
  const [first] = await tray()
  assert.deepEqual([first.extension, first.computer, first.first, first.unread], [{ id: 'example.buses', label: 'Buses', repository }, 'macbook-pro', true, true])
  const second = release({ module: moduleWriting('two') })
  await mac.build(second, 202)
  assert.equal((await tray())[0].id, first.id, 'Another save asking for the same is not news.')
  await allow(second)
  assert.deepEqual(await tray(), [])
  await mac.build(release({ module: moduleWriting('three'), runtime: { network } }), 202)
  const [wider] = await tray()
  assert.deepEqual([wider.first, wider.id === first.id], [false, false])
  await call('PUT', '/extensions/developer-mode', { enabled: false })
  assert.deepEqual(await tray(), [])
})

// Integration settings (Extension Runtime doc 12, HAK-385 and HAK-386): list and location settings, the module's search
// handler, and settings that list resources and apply without a reconnect.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { connectionSettingDefault, connectionSettingValueIssue, readChoices, readLocation, v1ExtensionManifestSchema, v2StandardCapabilities } from '@haku/contracts'
import { startRunner } from '@haku/extension-host/host'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const manifest = (connection, runtime = { module: { path: 'release/runtime.js', sha256: 'a'.repeat(64) }, network: [], location: { precision: 'precise', purpose: 'Sorts stops by distance' } }) => ({
  formatVersion: 1, id: 'example.buses', title: 'Buses', repository: 'example/buses', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection, ...(runtime ? { runtime } : {}),
})
const stops = { key: 'stops', label: 'Bus stops', type: 'choices', section: 'Bus stops', maxItems: 3, placeholder: 'Add a bus stop by name or code', required: false }
const place = { key: 'place', label: 'Location', type: 'location', section: 'Location', default: 'none', required: false }
const list = items => JSON.stringify(items.map(([value, label]) => ({ value, label })))

test('a manifest declares list and location settings in sections, and only with extension code', () => {
  assert.ok(v1ExtensionManifestSchema.safeParse(manifest({ household: true, settings: [place, stops] })).success)
  const issues = connection => v1ExtensionManifestSchema.safeParse(connection).error?.issues.map(issue => issue.message) ?? []
  assert.match(issues(manifest({ settings: [stops] }, null)).join(), /needs a runtime module/)
  assert.match(issues(manifest({ settings: [{ ...stops, maxItems: undefined }] })).join(), /how many items/)
  assert.ok(v1ExtensionManifestSchema.safeParse(manifest({ household: true, settings: [place, { ...stops, sorted: true }] })).success)
  assert.match(issues(manifest({ settings: [{ key: 'name', label: 'Name', sorted: true }] })).join(), /Only a choices setting is sorted/)
  assert.match(issues(manifest({ settings: [{ ...stops, visibleWhen: { key: 'mode', equals: 'areas' } }] })).join(), /Declare mode/)
  assert.match(issues(manifest({ settings: [place] }, { module: { path: 'release/runtime.js', sha256: 'a'.repeat(64) }, network: [] })).join(), /location data/)
  assert.match(issues(manifest({ household: true, settings: [{ ...place, allowNone: false }] })).join(), /default/)
  assert.ok(v1ExtensionManifestSchema.safeParse(manifest({ household: true, settings: Array.from({ length: 24 }, (_, index) => ({ key: `s${index}`, label: `Setting ${index}` })) })).success)
})

test('list and location values are checked as the Owner saves them', () => {
  assert.equal(connectionSettingValueIssue(stops, list([['59009', 'Yishun Int'], ['83139', 'Opp Blk 1']])), undefined)
  assert.match(connectionSettingValueIssue(stops, list([['1', 'a'], ['2', 'b'], ['3', 'c'], ['4', 'd']])), /at most 3/)
  assert.match(connectionSettingValueIssue(stops, list([['1', 'a'], ['1', 'b']])), /list of items/, 'values are distinct')
  assert.match(connectionSettingValueIssue(stops, '59009, 83139'), /list of items/)
  assert.deepEqual(readChoices(JSON.stringify([{ value: '59009', label: 'Yishun Int', detail: 'Yishun Ave 2' }])), [{ value: '59009', label: 'Yishun Int', detail: 'Yishun Ave 2' }])
  const coded = [{ value: '2027-01-08 SQ322', code: 'SQ322', label: 'Singapore to London' }]
  assert.deepEqual(readChoices(JSON.stringify(coded)), coded, 'the short code is saved too')
  assert.equal(readChoices(JSON.stringify([{ ...coded[0], code: 'A'.repeat(13) }])), undefined)
  assert.equal(connectionSettingValueIssue(place, '{"mode":"custom","latitude":1.43,"longitude":103.83}'), undefined)
  assert.match(connectionSettingValueIssue(place, '{"mode":"custom","latitude":91,"longitude":0}'), /latitude/)
  assert.match(connectionSettingValueIssue({ ...place, allowNone: false }, '{"mode":"none"}'), /Choose a location/)
  assert.deepEqual(readLocation(connectionSettingDefault(place)), { mode: 'none' })
  assert.deepEqual(readLocation(connectionSettingDefault({ ...place, default: undefined, allowNone: false })), { mode: 'household' })
})

test('a module reads a list as items and a location at the precision it was granted', async () => {
  const household = { latitude: 1.429612, longitude: 103.835381, timeZone: 'Asia/Singapore' }
  const code = 'globalThis.__module = { catalog: async () => [], settings: ctx => ctx.settings }'
  const read = async (precision, values) => {
    const runtime = runtimeDeclarationSchema.parse({ household: precision, settings: [{ key: 'stops', type: 'choices' }, { key: 'place', type: 'location' }] })
    const runner = await startRunner({ code, runtime, values, household, limits: defaultRunnerLimits })
    try { return (await runner.call('settings', [])).value }
    finally { runner.stop() }
  }
  const custom = '{"mode":"custom","latitude":1.352083,"longitude":103.819836}'
  assert.deepEqual(await read('precise', { stops: list([['59009', 'Yishun Int']]), place: custom }),
    { stops: [{ value: '59009', label: 'Yishun Int' }], place: { latitude: 1.352083, longitude: 103.819836 } })
  assert.deepEqual((await read('coarse', { place: custom })).place, { latitude: 1.35, longitude: 103.82 }, 'an approximate grant rounds a custom place too')
  assert.deepEqual((await read('precise', { place: '{"mode":"household"}' })).place, { latitude: household.latitude, longitude: household.longitude })
  assert.deepEqual((await read('coarse', { place: '{"mode":"household"}' })).place, { latitude: 1.43, longitude: 103.84 })
  assert.equal((await read('precise', { place: '{"mode":"none"}' })).place, null)
  assert.equal((await read('none', { place: custom })).place, null, 'without a location grant there is no place')
})

// A bus module: one resource per stop the Owner added, and a search that sorts by distance once there is a location.
const busCode = `
const all = [
  { value: '59009', label: 'Yishun Int', latitude: 1.4285, longitude: 103.8354 },
  { value: '59073', label: 'Blk 846', latitude: 1.4310, longitude: 103.8390 },
  { value: '83139', label: 'Opp Blk 1', latitude: 1.3150, longitude: 103.9020 },
];
const distance = (a, b) => Math.hypot(a.latitude - b.latitude, a.longitude - b.longitude);
globalThis.__module = {
  catalog: async ctx => (ctx.settings.stops ?? []).map((stop, order) => ({ key: stop.value, label: stop.label, capabilities: ['sensor.number.v1'], order })),
  refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: Number(key) / 1000, unit: '°C' } })),
  options: async (ctx, key, { query }) => {
    if (key !== 'stops') throw new Error('No such list');
    const place = ctx.settings.place;
    const found = all.filter(stop => !query || stop.value.startsWith(query) || stop.label.toLowerCase().includes(query.toLowerCase()));
    if (place) found.sort((a, b) => distance(a, place) - distance(b, place));
    return [...found.map(stop => ({ value: stop.value, label: stop.label, code: 'S' + stop.value.slice(0, 2), group: place ? 'Nearest first' : undefined })), { value: '', label: 'dropped' }, 'dropped'];
  },
};`

test('settings list the resources, the module answers searches, and a save applies without a reconnect', async () => {
  const runtime = runtimeDeclarationSchema.parse({ household: 'precise', settings: [{ key: 'stops', type: 'choices' }, { key: 'place', type: 'location' }] })
  const registry = new Map([['buses', { name: 'buses', code: busCode, runtime, trustedCertificates: {} }]])
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://buses', capabilities: v2StandardCapabilities,
    context: { settings: { place: '{"mode":"none"}' }, household: { latitude: 1.4296, longitude: 103.8354, timeZone: 'Asia/Singapore' } },
  }, async update => { updates.push(update) }, { runtimeModules: registry, runtimeTesting: { refreshMs: 60_000 } })
  const deadline = Date.now() + 15_000
  while (!updates.some(update => update.type === 'baseline.end') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20))
  try {
    assert.equal(updates.find(update => update.type === 'catalog.complete').resources.length, 0, 'a new connection has no stops')

    // No location: matches by name or code, no group. The unsaved Household choice sorts nearest first.
    assert.deepEqual((await session.options('stops', 'blk', { place: '{"mode":"none"}' })).map(item => item.value), ['59073', '83139'])
    const nearby = await session.options('stops', '', { place: '{"mode":"household"}' })
    assert.deepEqual(nearby.map(item => item.value), ['59009', '59073', '83139'])
    assert.equal(nearby[0].group, 'Nearest first')
    assert.equal(nearby[0].code, 'S59')
    assert.equal(nearby.length, 3, 'items without a value or label are dropped')
    await assert.rejects(session.options('areas', '', {}), /No such list/)

    // Adding two stops lists them and reports them at once; the connection stays up.
    assert.equal(await session.applySettings({ place: '{"mode":"household"}', stops: list([['59009', 'Yishun Int'], ['83139', 'Opp Blk 1']]) }), true)
    const added = updates.filter(update => update.type === 'resources.changed').at(-1)
    assert.deepEqual(added.upserts.map(resource => resource.key), ['59009', '83139'])
    assert.deepEqual(added.retiredKeys, [])
    const reported = () => updates.filter(update => update.type === 'observations').flatMap(update => update.observations.map(item => item.key))
    assert.deepEqual(reported(), ['59009', '83139'])

    // Removing one retires it; the one kept keeps its key, so bound widgets stay bound.
    assert.equal(await session.applySettings({ place: '{"mode":"household"}', stops: list([['83139', 'Opp Blk 1']]) }), true)
    const removed = updates.filter(update => update.type === 'resources.changed').at(-1)
    assert.deepEqual(removed.retiredKeys, ['59009'])
    assert.deepEqual(removed.upserts.map(resource => resource.key), ['83139'])
    const status = await session.status()
    assert.equal(status.calls.options, 3)
    assert.equal(status.calls.catalog, 3)
  } finally {
    session.close()
  }
  assert.equal(await session.closed, 'stopped')
})

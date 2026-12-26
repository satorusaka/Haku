// The production runtime client (HAK-322): the format handshake, and the renderer resources built from a
// snapshot's input states, grants, and history and calendar range reads.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { checkWidgetFormat, historyFreshUntil, isFormatMismatch, packagesOf, policiesFor, readCalendarRange, readHistory, readWithSettings, registryOf, serverAsset, spacePaths, undrawnName, widgetResources, WidgetFormatMismatch } from '../src/widget-runtime.ts'

const builtins = JSON.parse(readFileSync(new URL('../../../apps/server/src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
const builtin = key => builtins.find(item => item.key === key)
const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })
const respond = (body, status = 200) => async (url, init) => {
  respond.last = { url, init }
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

test('the client refuses a server of another widget format, then declares format 1 on every request', async () => {
  globalThis.fetch = respond({ widgetFormat: 2, registryDigest: 'x', serverVersion: 'dev' })
  await assert.rejects(checkWidgetFormat(), error => error instanceof WidgetFormatMismatch && isFormatMismatch(error))
  globalThis.fetch = respond({ widgetFormat: 1, registryDigest: 'x', serverVersion: 'dev' })
  assert.equal((await checkWidgetFormat()).widgetFormat, 1)
  assert.equal(respond.last.init.headers['X-Haku-Widget-Format'], '1')
})

test('live inputs become renderer resources with their grants; loading stays loading', () => {
  const light = builtin('haku.light')
  const state = {
    instanceId: 'a', availableActions: [{ inputKey: 'device', action: 'setPower' }, { inputKey: 'device', action: 'setLevel' }],
    inputs: { device: { availability: 'ready', value: { isOn: true, level: 40 }, receivedAt: '2026-12-17T01:00:00.000Z' } },
  }
  const { device } = widgetResources(light, state, { device: 'r1' })
  assert.deepEqual(device.actions, ['setPower', 'setLevel'])
  assert.equal(device.availability, 'ready')
  assert.deepEqual(device.report, { isOn: true, level: 40 })
  // A level can stream while dragging; power sends once, and shows at once only when the widget asks.
  assert.equal(device.policies.setLevel.length, 4)
  assert.deepEqual(device.policies.setPower, [{ send: 'release', feedback: 'confirmed' }, { send: 'release', feedback: 'optimistic' }])
  // The device's command interval comes from the snapshot (HAK-349); without one, the server's default.
  assert.equal(device.minIntervalMs, 500)
  assert.equal(widgetResources(light, { ...state, commandIntervals: { device: 250 } }, { device: 'r1' }).device.minIntervalMs, 250)
  const waiting = widgetResources(light, { ...state, availableActions: [], inputs: { device: { availability: 'loading', value: null, receivedAt: null } } }, { device: 'r1' })
  assert.equal(waiting.device.availability, 'loading')
  assert.deepEqual(waiting.device.actions, [])
  assert.deepEqual(policiesFor([]), {})
})

test('calendar inputs are read on request and loading until then', async () => {
  const month = builtin('haku.month')
  assert.equal(widgetResources(month, undefined, { calendar: 'c1' }).calendar.availability, 'loading')
  const report = { zone: 'Asia/Singapore', range: { start: '2026-11-30', end: '2027-01-11' }, coverage: [], truncated: true, maxItems: 80, asOf: '2026-12-17T01:00:00Z', calendars: [], events: [] }
  globalThis.fetch = respond(report)
  const read = await readCalendarRange(spacePaths('s1'), month, 'calendar', 'c1', report.range)
  assert.equal(respond.last.url, '/api/v1/spaces/s1/calendar-range/c1?start=2026-11-30&end=2027-01-11&maxItems=80')
  assert.equal(read.availability, 'ready')
  assert.equal(read.complete, false, 'a truncated range is incomplete')
  assert.equal(widgetResources(month, undefined, { calendar: 'c1' }, { calendar: read }).calendar, read)
  globalThis.fetch = respond({ code: 'NOT_FOUND' }, 404)
  assert.equal((await readCalendarRange(spacePaths('s1'), month, 'calendar', 'c1', report.range)).availability, 'unavailable')
})

test('the registry adds the extension capabilities a snapshot carries, never overriding a standard one', () => {
  const registry = registryOf({ capabilities: [{ name: 'test.bus.v1', report: { type: 'object', properties: {} }, actions: {} }] })
  assert.ok(registry['test.bus.v1'] && registry['calendar.range.v1'] && registry['history.sample.v1'])
})

test('hosts load pictures from this server only, such as media artwork (HAK-362)', () => {
  const artwork = '/api/v1/spaces/00000000-0000-4000-8000-000000000001/pictures/00000000-0000-4000-8000-000000000002?v=0123456789abcdef'
  assert.equal(serverAsset(artwork), artwork)
  assert.equal(serverAsset('/api/v1/runtime/pictures/x?v=1'), '/api/v1/runtime/pictures/x?v=1')
  for (const source of ['https://cdn.example/a.jpg', '//evil.example/a.jpg', '/api/v1/../../etc', 'javascript:alert(1)', '/studio/a.png', 42, null]) {
    assert.equal(serverAsset(source), undefined, String(source))
  }
})

test('a list input gets each entry\'s grants, and reads each entry\'s history named as the snapshot says (HAK-481, HAK-482)', async () => {
  const grid = { formatVersion: 1, kind: 'widget', key: 'demo.grid', release: '1.0.0', title: 'Grid', settings: {}, layouts: [],
    inputs: { lights: { capability: 'light.power.v1', multiple: {} }, temps: { capability: 'history.sample.v1', multiple: {}, history: { window: '6h', resolution: 'raw', maxItems: 10 } } } }
  const r1 = '00000000-0000-4000-8000-000000000001', r2 = '00000000-0000-4000-8000-000000000002'
  const state = { instanceId: 'a', availableActions: [{ inputKey: 'lights', action: 'setPower', resourceId: r1 }, { inputKey: 'lights', action: 'setPower', resourceId: r2 },
    { inputKey: 'lights', action: 'setLevel', resourceId: r2 }],
    inputs: { lights: { availability: 'ready', value: { entries: [] }, receivedAt: '2026-12-17T01:00:00.000Z' } } }
  const { lights } = widgetResources(grid, state, { lights: [r1, r2] })
  assert.deepEqual(lights.actions, ['setPower', 'setLevel'])
  assert.deepEqual(lights.entryActions, { [r1]: ['setPower'], [r2]: ['setPower', 'setLevel'] })
  const window = { start: '2026-12-12T00:00:00Z', end: '2026-12-12T06:00:00Z' }
  const history = { kind: 'sample', metric: 't', unit: '°C', zone: 'UTC', window, resolution: 'raw', maxItems: 10, coverage: [window], gaps: [],
    asOf: '2026-12-12T06:00:00Z', generatedAt: '2026-12-12T06:00:00Z', freshUntil: '2999-12-12T06:05:00Z', revision: '1', samples: [] }
  const urls = []
  globalThis.fetch = async url => {
    urls.push(url)
    return url.includes(r2) ? new Response('{}', { status: 503 }) : new Response(JSON.stringify(history), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const read = await readHistory(spacePaths('s1'), grid, 'temps', [r1, r2], undefined, [{ key: r1, name: 'Kitchen', color: 'teal' }, { key: r2, name: 'Hall' }])
  assert.equal(urls.length, 2)
  assert.deepEqual(read.report.entries.map(entry => [entry.entry.name, entry.entry.color, entry.entry.availability, entry.unit]),
    [['Kitchen', 'teal', 'ready', '°C'], ['Hall', 'blue', 'unavailable', undefined]])
  assert.equal(read.availability, 'ready')
  assert.equal(historyFreshUntil(read), Date.parse(history.freshUntil))
})

test('the packages of one set of definitions are checked once, however often its values change', () => {
  let reads = 0
  const light = builtin('haku.light')
  // Checking a package reads its layouts; the count shows whether it was checked again.
  const manifest = { ...light, get layouts() { reads++; return light.layouts } }
  const definitions = [{ definitionId: 'haku.light', package: manifest }]
  const first = packagesOf({ definitions, widgets: [] })
  assert.equal(first.get('haku.light'), manifest)
  assert.ok(reads > 0)
  reads = 0
  assert.equal(packagesOf({ definitions, widgets: [{ instanceId: 'a' }] }), first)
  assert.equal(reads, 0)
  // Other definitions, or other extension capabilities to check them against, are checked anew.
  assert.notEqual(packagesOf({ definitions: [...definitions], widgets: [] }), first)
  assert.notEqual(packagesOf({ definitions, widgets: [], capabilities: [] }), first)
})

test('a widget left out of the packages keeps a name: the household\'s, else its package title', () => {
  const definitions = [{ definitionId: 'seerr.recent', package: { formatVersion: 1, kind: 'widget', key: 'seerr.recent', release: '1', title: 'Recent requests', layouts: 'from a newer Haku' } }]
  assert.equal(packagesOf({ definitions, widgets: [] }).size, 0)
  assert.equal(undrawnName(definitions, { definitionId: 'seerr.recent', settings: {} }), 'Recent requests')
  assert.equal(undrawnName(definitions, { definitionId: 'seerr.recent', settings: { label: ' Films ' } }), 'Films')
  assert.equal(undrawnName(definitions, { definitionId: 'seerr.recent', settings: { label: ' ' } }), 'Recent requests')
  assert.equal(undrawnName(definitions, { definitionId: 'gone', settings: {} }), 'Widget')
})

test('an input that passes settings shows the report made for them, as fresh as its resource, with its controls (HAK-723)', async () => {
  const list = { formatVersion: 1, kind: 'widget', key: 'test.list', release: '1.0.0', title: 'List', layouts: [],
    settings: { sort: { kind: 'choice', label: 'Sort', default: 'title', options: [{ value: 'title', label: 'Title' }, { value: 'new', label: 'New' }] }, name: { kind: 'text', label: 'Name', default: '' } },
    inputs: { list: { capability: 'light.power.v1', settings: ['sort'] } } }
  const state = availability => ({ instanceId: 'a', availableActions: [{ inputKey: 'list', action: 'setPower' }],
    inputs: { list: { availability, value: availability === 'unavailable' ? null : { isOn: false }, receivedAt: '2026-12-27T01:00:00.000Z' } } })
  const shown = (availability, read) => { const { list: { report, availability: now } } = widgetResources(list, state(availability), { list: 'r1' }, { list: read }); return [now, report] }
  assert.deepEqual(shown('ready'), ['loading', null], 'the resource’s own report would be the wrong one')
  globalThis.fetch = respond({ report: { isOn: true } })
  const read = await readWithSettings(spacePaths('s1'), list, 'list', 'r1', { name: 'Mine' })
  const url = new URL(respond.last.url, 'https://haku.test')
  assert.equal(url.pathname, '/api/v1/spaces/s1/resource-report/r1')
  assert.deepEqual(Object.fromEntries(url.searchParams), { capability: 'light.power.v1', settings: '{"sort":"title"}' })
  assert.deepEqual(shown('ready', read), ['ready', { isOn: true }])
  assert.deepEqual(shown('stale', read), ['stale', { isOn: true }])
  assert.deepEqual(shown('unavailable', read), ['unavailable', null])
  assert.deepEqual(widgetResources(list, state('ready'), { list: 'r1' }, { list: read }).list.actions, ['setPower'])
  // The module leaves it to the resource's own report.
  globalThis.fetch = respond({ report: null })
  assert.deepEqual(shown('ready', await readWithSettings(spacePaths('s1'), list, 'list', 'r1', {})), ['ready', { isOn: false }])
  globalThis.fetch = respond({}, 503)
  assert.deepEqual(shown('ready', await readWithSettings(spacePaths('s1'), list, 'list', 'r1', {})), ['unavailable', null])
})

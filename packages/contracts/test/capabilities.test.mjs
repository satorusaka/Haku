import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  v2CapabilityDefinitionSchema, v2CapabilityRegistry, v2CapabilityReportMaxBytes, v2ReportValidator, v2StandardCapabilities,
  v2ValueValidator, v2WidgetPackageSchemaFor, v2WorstCaseValue,
} from '@haku/contracts'

const messages = result => result.error?.issues.map(issue => issue.message)
const paths = result => result.error?.issues.map(issue => issue.path.join('.'))

const contributions = {
  name: 'github.contributions.v1',
  report: {
    type: 'object', required: ['total', 'days'], properties: {
      total: { type: 'integer', minimum: 0 },
      login: { type: 'string', maxLength: 39, nullable: true },
      days: {
        type: 'array', maxItems: 371,
        items: { type: 'object', required: ['date', 'count'], properties: { date: { type: 'string', maxLength: 10 }, count: { type: 'integer', minimum: 0 } } },
      },
    },
  },
  actions: {
    refresh: { args: { type: 'object', properties: {} } },
    setRange: { args: { type: 'object', required: ['weeks'], properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 }, scope: { type: 'string', maxLength: 16, enum: ['public', 'all'] } } } },
    setPrivate: { args: { type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } } } },
  },
}

test('a bounded capability definition validates', () => {
  const result = v2CapabilityDefinitionSchema.safeParse(contributions)
  assert.ok(result.success, JSON.stringify(result.error?.issues))
})

test('schemas must declare bounds and stay within the limits', () => {
  const unbounded = structuredClone(contributions)
  delete unbounded.report.properties.days.maxItems
  delete unbounded.report.properties.login.maxLength
  assert.deepEqual(paths(v2CapabilityDefinitionSchema.safeParse(unbounded)), ['report.properties.login.maxLength', 'report.properties.days.maxItems'])

  let deep = { type: 'boolean' }
  for (let i = 0; i < 6; i += 1) deep = { type: 'object', properties: { next: deep } }
  const tooDeep = { ...contributions, report: { type: 'object', properties: { deep } } }
  assert.match(messages(v2CapabilityDefinitionSchema.safeParse(tooDeep))[0], /nests at most 6 objects, arrays or maps/)

  const extras = structuredClone(contributions)
  extras.report.properties.total.pattern = '^[0-9]+$'
  extras.report.required.push('missing')
  assert.equal(v2CapabilityDefinitionSchema.safeParse(extras).success, false)

  const nested = structuredClone(contributions)
  nested.actions.refresh.args.properties.filter = { type: 'object', properties: {} }
  assert.equal(v2CapabilityDefinitionSchema.safeParse(nested).success, false, 'action arguments are scalars')

  assert.equal(v2CapabilityDefinitionSchema.safeParse({ ...contributions, name: 'Contributions' }).success, false)
  assert.equal(v2CapabilityDefinitionSchema.safeParse({ ...contributions, actions: { 'Do-It': { args: { type: 'object', properties: {} } } } }).success, false)
})

test('a schema whose largest report exceeds 64 KB is rejected', () => {
  const big = structuredClone(contributions)
  big.report.properties.days.items.properties.date.maxLength = 200
  assert.match(messages(v2CapabilityDefinitionSchema.safeParse(big))[0], /The largest report this schema allows is \d+ bytes; the limit is 65536/)
  const worst = v2WorstCaseValue(contributions.report)
  assert.equal(worst.days.length, 371)
  assert.equal(worst.login.length, 39)
  assert.ok(new TextEncoder().encode(JSON.stringify(worst)).length <= v2CapabilityReportMaxBytes)
  assert.ok(v2ValueValidator(contributions.report).safeParse(worst).success, 'the worst case is itself a valid report')
})

test('reports and arguments are checked against the schema', () => {
  const report = v2ReportValidator(contributions)
  assert.ok(report.safeParse({ total: 3, login: null, days: [{ date: '2026-11-30', count: 3 }] }).success)
  assert.equal(report.safeParse({ total: 3 }).success, false, 'days is required')
  assert.equal(report.safeParse({ total: -1, days: [] }).success, false)
  assert.equal(report.safeParse({ total: 1.5, days: [] }).success, false)
  assert.equal(report.safeParse({ total: 1, days: [], extra: true }).success, false)
  assert.equal(report.safeParse({ total: 1, days: [], login: 'a\u0000b' }).success, false)
  assert.equal(report.safeParse({ total: 1, days: Array.from({ length: 372 }, () => ({ date: 'x', count: 0 })) }).success, false)
  const args = v2ValueValidator(contributions.actions.setRange.args)
  assert.ok(args.safeParse({ weeks: 4, scope: 'all' }).success)
  assert.equal(args.safeParse({ weeks: 4, scope: 'secret' }).success, false)
  assert.equal(args.safeParse({ weeks: 60 }).success, false)
})

test('standard capabilities use the same schema language', () => {
  for (const [name, contract] of Object.entries(v2StandardCapabilities)) {
    assert.ok(v2CapabilityDefinitionSchema.safeParse({ name, ...contract }).success, name)
  }
  const light = v2ReportValidator(v2StandardCapabilities['light.power.v1'])
  assert.ok(light.safeParse({ isOn: true, level: 40 }).success)
  assert.equal(light.safeParse({ isOn: true, level: 140 }).success, false)
  assert.throws(() => v2CapabilityRegistry([contributions, contributions]), /defined twice/)
})

test('sensor reports support optional numeric precision and bounded read-only states', () => {
  const number = v2ReportValidator(v2StandardCapabilities['sensor.number.v1'])
  assert.equal(number.safeParse({ value: 12.34, unit: 'W' }).success, true)
  assert.equal(number.safeParse({ value: 12.34, digits: 0, deviceClass: 'power' }).success, true)
  assert.equal(number.safeParse({ value: 0, digits: 6 }).success, true)
  for (const digits of [-1, 7, '0', 1.5, null]) assert.equal(number.safeParse({ value: 1, digits }).success, false)
  assert.equal(number.safeParse({ value: 1, deviceClass: 'x'.repeat(33) }).success, false)

  const state = v2StandardCapabilities['sensor.state.v1']
  const validate = v2ReportValidator(state)
  assert.deepEqual(state.actions, {})
  for (const active of [true, false, null]) assert.equal(validate.safeParse({ state: 'on', label: 'Open', active }).success, true)
  assert.equal(validate.safeParse({ state: 'x'.repeat(255), label: 'A'.repeat(64), active: null, deviceClass: 'enum' }).success, true)
  for (const report of [{ state: 'on', label: 'Open' }, { state: 'x'.repeat(256), label: 'A', active: true },
    { state: 'on', label: 'A'.repeat(65), active: true }, { state: 'on', label: 'Open', active: 'on' }]) {
    assert.equal(validate.safeParse(report).success, false)
  }
})

test('media playback reports a track, a measured position and what the player supports', () => {
  const media = v2ReportValidator(v2StandardCapabilities['media.playback.v1'])
  const supports = { play: true, pause: true, next: true, previous: false, setVolume: true }
  assert.ok(media.safeParse({
    state: 'playing', title: 'Blue in Green', artist: 'Miles Davis', album: 'Kind of Blue', source: 'Kitchen speaker',
    artwork: '/api/media_player_proxy/media_player.kitchen?token=abc', duration: 337.5, position: 12.25,
    positionAt: '2026-11-30T09:30:00.000Z', volume: 35, supports,
  }).success)
  assert.ok(media.safeParse({ state: 'idle', title: null, artwork: null, position: null, supports }).success)
  assert.equal(media.safeParse({ state: 'buffering', supports }).success, false, 'only playing, paused and idle')
  assert.equal(media.safeParse({ state: 'idle' }).success, false, 'supports is required')
  assert.equal(media.safeParse({ state: 'idle', volume: 101, supports }).success, false)
  assert.equal(media.safeParse({ state: 'idle', position: -1, supports }).success, false)
  assert.deepEqual(Object.keys(v2StandardCapabilities['media.playback.v1'].actions), ['play', 'pause', 'next', 'previous', 'setVolume', 'setPower', 'seek', 'setShuffle', 'setRepeat', 'setSource'])
  assert.ok(media.safeParse({ state: 'idle', isOn: false, supports: { ...supports, setPower: true } }).success, 'power is optional')
  assert.ok(media.safeParse({ state: 'paused', supports: { ...supports, seek: true } }).success, 'seek is optional (HAK-161)')
  // Shuffle, repeat and the input (HA round-out): optional, so earlier reports stay valid.
  const options = {
    state: 'playing', source: 'HDMI 1', sources: ['HDMI 1', 'HDMI 2', 'TV'], app: 'Netflix', shuffle: true, repeat: 'one',
    repeatModes: ['off', 'all', 'one'], supports: { ...supports, shuffle: true, repeat: true, source: true },
  }
  assert.ok(media.safeParse(options).success)
  assert.ok(media.safeParse({ ...options, shuffle: null, repeat: null, app: null }).success)
  assert.equal(media.safeParse({ ...options, repeat: 'shuffle' }).success, false, 'repeat is off, all or one')
  assert.equal(media.safeParse({ ...options, sources: Array(17).fill('TV') }).success, false, 'at most 16 inputs')
  const actions = v2StandardCapabilities['media.playback.v1'].actions
  assert.deepEqual(actions.setRepeat.args.properties.repeat.enum, ['off', 'all', 'one'])
  assert.deepEqual(actions.setShuffle.args.required, ['shuffle'])
  assert.deepEqual(actions.setSource.args.required, ['source'])
})

test('calendar events are a bounded, read-only list', () => {
  const calendar = v2ReportValidator(v2StandardCapabilities['calendar.events.v1'])
  const event = { title: 'School run', start: '2026-11-30T08:15:00+00:00', end: '2026-11-30T08:45:00+00:00', allDay: false, calendar: 'Family' }
  assert.ok(calendar.safeParse({ events: [] }).success)
  assert.ok(calendar.safeParse({ events: [event, { title: 'Bins', start: '2026-12-01T00:00:00+00:00', end: '2026-12-02T00:00:00+00:00', allDay: true }] }).success)
  assert.ok(calendar.safeParse({ events: Array(40).fill(event) }).success)
  assert.equal(calendar.safeParse({ events: Array(41).fill(event) }).success, false, 'at most 40 events')
  // Combined calendars number each event by its calendar's place in the list and list the calendars.
  assert.ok(calendar.safeParse({ events: [{ ...event, calendarIndex: 2 }], calendars: ['Work', 'Family', 'School'] }).success)
  assert.equal(calendar.safeParse({ events: [{ ...event, calendarIndex: 8 }] }).success, false)
  assert.equal(calendar.safeParse({ events: [{ ...event, allDay: undefined }] }).success, false)
  assert.equal(calendar.safeParse({}).success, false)
  assert.deepEqual(v2StandardCapabilities['calendar.events.v1'].actions, {})
  const worst = new TextEncoder().encode(JSON.stringify(v2WorstCaseValue(v2StandardCapabilities['calendar.events.v1'].report))).length
  // 40 events from combined calendars; still within the 64 KB a report may take.
  assert.ok(worst <= 64 * 1024, `the largest calendar report is ${worst} bytes`)
})

const registry = { ...v2StandardCapabilities, ...v2CapabilityRegistry([contributions]) }
const schema = v2WidgetPackageSchemaFor(registry)
const widget = root => ({
  formatVersion: 2, key: 'example.graph', release: '1.0.0', title: 'Graph',
  inputs: { contrib: { capability: 'github.contributions.v1' }, light: { capability: 'light.power.v1' } },
  settings: {}, layouts: [{ footprint: '4x2', root }],
})
const stack = (...children) => ({ type: 'stack', children })

test('binds follow nested fields and repeated items through the report schema', () => {
  const good = widget(stack(
    { type: 'text', role: 'title', text: { bind: 'contrib.login' } },
    { type: 'text', role: 'body', text: { bind: 'contrib.days.0.date' } },
    { type: 'repeat', items: { bind: 'contrib.days' }, limit: 7, template: { type: 'value', value: { bind: 'item.count' } } },
    { type: 'sparkline', points: { bind: 'contrib.days' }, limit: 30 },
  ))
  assert.ok(schema.safeParse(good).success, JSON.stringify(schema.safeParse(good).error?.issues))

  const bad = widget(stack(
    { type: 'text', role: 'body', text: { bind: 'contrib.days.date' } },
    { type: 'text', role: 'body', text: { bind: 'contrib.total.value' } },
    { type: 'repeat', items: { bind: 'contrib.days' }, limit: 7, template: { type: 'value', value: { bind: 'item.weight' } } },
    { type: 'repeat', items: { bind: 'contrib.total' }, limit: 7, template: { type: 'spacer' } },
    { type: 'chart', kind: 'bar', series: { bind: 'contrib' }, limit: 7 },
  ))
  assert.deepEqual(messages(schema.safeParse(bad)), [
    'github.contributions.v1 has no field days.date.',
    'github.contributions.v1 has no field total.value.',
    'The repeated item has no field weight.',
    'contrib.total is not a list.',
    'contrib is not a list.',
  ])
})

test('controls send arguments that match the action', () => {
  const good = widget(stack(
    { type: 'button', input: 'contrib', action: 'refresh', label: 'Refresh' },
    { type: 'button', input: 'contrib', action: 'setRange', args: { weeks: 12, scope: 'public' } },
    { type: 'button', input: 'contrib', action: 'setRange', args: { weeks: { bind: 'contrib.total' } } },
    { type: 'toggle', input: 'contrib', action: 'setPrivate', value: false },
    { type: 'stepper', input: 'contrib', action: 'setRange', value: 4, min: 1, max: 53, step: 1 },
  ))
  assert.ok(schema.safeParse(good).success, JSON.stringify(schema.safeParse(good).error?.issues))

  const bad = widget(stack(
    { type: 'button', input: 'contrib', action: 'setRange', args: { scope: 'secret', colour: 'red' } },
    { type: 'button', input: 'contrib', action: 'setRange', args: { weeks: 2.5 } },
    { type: 'toggle', input: 'contrib', action: 'setRange', value: true },
    { type: 'slider', input: 'light', action: 'setPower', value: 1, min: 0, max: 1, step: 1 },
    { type: 'stepper', input: 'contrib', action: 'setRange', value: 4, min: 0, max: 60, step: 0.5 },
  ))
  assert.deepEqual(messages(schema.safeParse(bad)), [
    'setRange argument scope must be one of public, all.',
    'setRange takes no argument colour.',
    'setRange needs argument weeks.',
    'setRange argument weeks must be a whole number.',
    'A toggle sends a true or false value, so setRange must take one required argument of that type.',
    'A slider sends a number value, so setPower must take one required argument of that type.',
    'setRange takes weeks from 1.',
    'setRange takes weeks up to 53.',
    'setRange takes a whole number, so min and step must be whole numbers.',
  ])
})

test('stored widget versions may use capabilities the client does not know', async () => {
  const { v2StoredWidgetPackageSchema, v2WidgetPackageSchema, v1ExtensionManifestSchema } = await import('@haku/contracts')
  const stored = widget(stack(
    { type: 'text', role: 'title', text: { bind: 'contrib.login' } },
    { type: 'button', input: 'contrib', action: 'refresh', label: 'Refresh' },
    { type: 'toggle', input: 'light', action: 'setPower', value: true },
  ))
  assert.deepEqual(messages(v2WidgetPackageSchema.safeParse(stored)), ['Unknown capability github.contributions.v1.'])
  assert.ok(v2StoredWidgetPackageSchema.safeParse(stored).success)
  const badStandard = widget(stack({ type: 'text', role: 'title', text: { bind: 'light.brightness' } }))
  assert.deepEqual(messages(v2StoredWidgetPackageSchema.safeParse(badStandard)), ['light.power.v1 has no field brightness.'],
    'standard capabilities are still checked')

  const manifest = {
    formatVersion: 1, id: 'example.github', title: 'GitHub', repository: 'example/haku-github', version: '1.0.0',
    compatibility: { serverMajor: 1 }, widgets: [], capabilities: [{ path: 'contributions.capability.json', sha256: 'a'.repeat(64) }],
  }
  assert.ok(v1ExtensionManifestSchema.safeParse(manifest).success)
  const many = { ...manifest, capabilities: Array.from({ length: 9 }, (_, index) => ({ path: `c${index}.json`, sha256: 'a'.repeat(64) })) }
  assert.equal(v1ExtensionManifestSchema.safeParse(many).success, false)
})

test('a map holds values under text keys, bounded in number and key length', () => {
  const tags = { name: 'example.tags.v1', actions: {}, report: { type: 'object', properties: {
    tags: { type: 'map', maxEntries: 4, values: { type: 'string', maxLength: 8, nullable: true } },
  } } }
  assert.ok(v2CapabilityDefinitionSchema.safeParse(tags).success, JSON.stringify(v2CapabilityDefinitionSchema.safeParse(tags).error?.issues))
  const valid = v2ReportValidator(tags)
  assert.ok(valid.safeParse({ tags: { eco: 'leaf', 'Night mode': null } }).success, 'keys are any text, not field names')
  assert.ok(valid.safeParse({ tags: {} }).success)
  assert.equal(valid.safeParse({ tags: { a: 'x', b: 'x', c: 'x', d: 'x', e: 'x' } }).success, false, 'at most maxEntries')
  assert.equal(valid.safeParse({ tags: { ['k'.repeat(65)]: 'x' } }).success, false, 'keys are at most 64 characters')
  assert.equal(valid.safeParse({ tags: { '': 'x' } }).success, false, 'keys are not empty')
  assert.equal(valid.safeParse({ tags: { 'a\u0000': 'x' } }).success, false, 'keys have no control characters')
  assert.equal(valid.safeParse({ tags: { a: 'too long text' } }).success, false, 'values follow their schema')

  const worst = v2WorstCaseValue(tags.report)
  assert.equal(Object.keys(worst.tags).length, 4, 'the worst case fills every entry')
  assert.ok(Object.keys(worst.tags).every(key => key.length === 64))
  assert.ok(valid.safeParse(worst).success, 'the worst case is itself a valid report')

  const unbounded = structuredClone(tags)
  delete unbounded.report.properties.tags.maxEntries
  assert.deepEqual(paths(v2CapabilityDefinitionSchema.safeParse(unbounded)), ['report.properties.tags.maxEntries'])
  const huge = structuredClone(tags)
  huge.report.properties.tags = { type: 'map', maxEntries: 400, values: { type: 'string', maxLength: 200 } }
  assert.match(messages(v2CapabilityDefinitionSchema.safeParse(huge))[0], /The largest report this schema allows/)
  let deep = { type: 'boolean' }
  for (let i = 0; i < 6; i += 1) deep = { type: 'map', maxEntries: 1, values: deep }
  assert.match(messages(v2CapabilityDefinitionSchema.safeParse({ ...tags, report: { type: 'object', properties: { deep } } }))[0], /nests at most 6/)
})

test('a mode report may carry an icon and a name for an option, keyed by the option (ADR-036)', () => {
  const valid = v2ReportValidator(v2StandardCapabilities['control.mode.v1'])
  const report = { mode: 'eco', modes: ['none', 'eco', 'Night mode'], icons: { eco: 'leaf', 'Night mode': 'moon' }, labels: { none: 'None' } }
  assert.equal(valid.safeParse(report).success, true)
  assert.equal(valid.safeParse({ mode: 'eco', modes: ['eco'] }).success, true, 'both are optional')
  const many = Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`m${index}`, 'leaf']))
  assert.equal(valid.safeParse({ ...report, icons: many }).success, false, 'at most 16, like modes')
  assert.equal(valid.safeParse({ ...report, labels: { eco: 'x'.repeat(65) } }).success, false)
  assert.equal(valid.safeParse({ ...report, icons: { eco: 7 } }).success, false)
  assert.equal(valid.safeParse({ ...report, icons: [null, 'leaf', null] }).success, false, 'not a list in the order of modes')
})

test('weather.forecast.v1 carries today and up to 9 days after', () => {
  const weather = v2ReportValidator(v2StandardCapabilities['weather.forecast.v1'])
  const days = count => Array.from({ length: count }, (_, index) => ({ time: new Date(Date.UTC(2026, 11, 12 + index, 4)).toISOString(), high: 31, low: 25 }))
  assert.equal(weather.safeParse({ unit: '°C', hourly: [], daily: days(10) }).success, true)
  assert.equal(weather.safeParse({ unit: '°C', hourly: [], daily: days(11) }).success, false)
})

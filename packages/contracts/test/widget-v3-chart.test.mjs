import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalJson, standardRegistry, validateManifest } from '@haku/contracts/v3'
import {
  band, chart, fit, historyInput, input, lineChart, plot, sparkline, steps, verticalFade, widget, windowTime, zeroBased,
} from '@haku/sdk/v3'

// The five reference plots of doc 17, written with the public SDK.
const six = { window: '6h', resolution: 'raw', maxItems: 72 }
const indoor = historyInput('indoor', 'history.sample.v1', six)
const outdoor = historyInput('outdoor', 'history.sample.v1', { ...six, maxItems: 40 })
const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })
const door = historyInput('door', 'history.state.v1', { window: '6h', resolution: 'raw', maxItems: 12 })
const git = input('git', 'demo.contributions.v1')
const registry = {
  ...standardRegistry,
  'demo.contributions.v1': {
    report: { type: 'object', required: ['days'], properties: { days: { type: 'array', maxItems: 371, items: {
      type: 'object', required: ['date', 'weekIndex', 'weekday', 'count'], properties: {
        date: { type: 'string', maxLength: 10 }, weekIndex: { type: 'integer', minimum: 0, maximum: 52 },
        weekday: { type: 'integer', minimum: 0, maximum: 6 }, count: { type: 'integer', minimum: 0 },
      },
    } } } },
    actions: {},
  },
}

const temperature = chart({
  sources: { a: indoor.series }, scales: { x: windowTime(), y: fit('°C') },
  paints: { wash: verticalFade('accent', 0.5, 0) }, summary: 'extrema',
}, plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }),
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }),
   plot.rule(24, 'secondary', '24 °C'))
const comparison = chart({
  sources: { inside: indoor.series, outside: outdoor.series }, scales: { x: windowTime(), y: fit('°C') },
  axes: ['x', 'y'], legend: 'latest', summary: 'compare',
}, plot.line('inside', 'at', 'value', { paint: 'accent', gaps: 'break' }),
   plot.line('outside', 'at', 'value', { paint: 'secondary', pattern: 'dash', gaps: 'break' }))
const energy = chart({
  sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x'], summary: 'sum',
}, plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', currentPaint: 'accent' }))
const activity = chart({
  sources: { d: door.series }, scales: { x: windowTime() }, summary: 'transitions',
}, plot.interval('d', { x: 'start', x2: 'end', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', paint: 'accent' }))
const contributions = chart({
  sources: { d: git.field('days') },
  scales: { x: band('weekIndex', 53), y: band('weekday', 7), color: steps('count', [1, 4, 8, 12], ['track', 'levelFaint', 'level', 'levelStrong', 'accent']) },
  summary: 'sum',
}, plot.rect('d', { x: 'weekIndex', y: 'weekday', color: 'count' }))

const references = widget('demo.charts', '1.0.0', 'Charts', [indoor, outdoor, meter, door, git], {
  '2x2': temperature, '4x2': comparison, '4x3': energy, '4x1': activity, '5x2': contributions,
})
const only = (root, inputs = references.inputs) => ({ ...references, inputs, layouts: [{ footprint: '4x2', root }] })
const codes = (manifest, reg = registry) => validateManifest(manifest, reg).map(issue => issue.code + ' ' + issue.path)

test('the five reference charts validate and serialise deterministically', () => {
  assert.deepEqual(validateManifest(references, registry), [])
  assert.equal(canonicalJson(references), canonicalJson(JSON.parse(JSON.stringify(references))))
  assert.deepEqual(references.inputs.indoor, { capability: 'history.sample.v1', history: six })
  assert.deepEqual(temperature.sources, { a: { ref: 'indoor.samples' } })
  assert.deepEqual(temperature.paints.wash.stops, [[0, 'accent', 0.5], [1, 'accent', 0]])
  assert.deepEqual(energy.marks[0], { type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', currentPaint: 'accent' })
})

test('sparkline and lineChart expand into the same grammar', () => {
  const mini = sparkline(indoor.series, { x: 'at', y: 'value', unit: '°C' })
  const cpu = lineChart(indoor.series, { x: 'at', y: 'value', unit: '%', domain: [0, 100] })
  assert.equal(mini.type, 'chart')
  assert.equal(mini.axes, undefined)
  assert.deepEqual(cpu.axes, ['x', 'y'])
  assert.deepEqual(cpu.scales.y, { kind: 'linear', domain: [0, 100], unit: '%' })
  assert.deepEqual(validateManifest(only(mini), registry), [])
  assert.deepEqual(validateManifest(only(cpu), registry), [])
})

test('fields are checked against the bound list even when it is empty', () => {
  const typo = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.line('a', 'at', 'valu', { paint: 'accent', gaps: 'break' }))
  assert.deepEqual(codes(only(typo)), ['FIELD_MISSING /layouts/0/root/marks/0/y'])
  const meterAsSeries = chart({ sources: { a: meter.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }))
  assert.deepEqual(codes(only(meterAsSeries)), ['FIELD_MISSING /layouts/0/root/marks/0/x', 'FIELD_MISSING /layouts/0/root/marks/0/y'])
  const unknownSource = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.line('b', 'at', 'value', { paint: 'accent', gaps: 'break' }))
  assert.deepEqual(codes(only(unknownSource)), ['SOURCE_MISSING /layouts/0/root/marks/0/source'])
})

test('nulls need a gap policy, time needs a history instant, and kinds stay apart', () => {
  const noBreak = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.line('a', 'at', 'value', { paint: 'accent' }))
  assert.deepEqual(codes(only(noBreak)), ['NULL_POLICY_REQUIRED /layouts/0/root/marks/0/y'])
  const valueAsTime = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.point('a', 'value', 'value', { paint: 'accent' }))
  assert.deepEqual(codes(only(valueAsTime)), ['FIELD_TYPE /layouts/0/root/marks/0/x'])
  const intervalOnSamples = chart({ sources: { a: indoor.series }, scales: { x: windowTime() }, summary: 'transitions' },
    plot.interval('a', { x: 'at', x2: 'at', paint: 'accent' }))
  assert.ok(codes(only(intervalOnSamples)).includes('HISTORY_KIND /layouts/0/root/marks/0/source'))
  const wrongState = chart({ sources: { d: door.series }, scales: { x: windowTime() }, summary: 'transitions' },
    plot.interval('d', { x: 'start', x2: 'end', openEnd: 'asOf', where: { field: 'state', equals: 'ajar' }, paint: 'accent' }))
  assert.deepEqual(codes(only(wrongState)), ['DOMAIN_MISMATCH /layouts/0/root/marks/0/where/equals'])
  const closedEnd = chart({ sources: { d: door.series }, scales: { x: windowTime() }, summary: 'transitions' },
    plot.interval('d', { x: 'start', x2: 'end', paint: 'accent' }))
  assert.deepEqual(codes(only(closedEnd)), ['NULL_POLICY_REQUIRED /layouts/0/root/marks/0/x2'], 'an open end needs openEnd')
})

test('a shared time axis needs one requested window, and a history request needs a history input', () => {
  const day = historyInput('outdoor', 'history.sample.v1', { ...six, window: '24h' })
  const mixed = only(comparison, { ...references.inputs, outdoor: { capability: 'history.sample.v1', history: day.history } })
  assert.deepEqual(codes(mixed), ['WINDOW_MISMATCH /layouts/0/root/sources'])
  const unrequested = only(comparison, { ...references.inputs, outdoor: { capability: 'history.sample.v1' } })
  assert.deepEqual(codes(unrequested), ['HISTORY_REQUEST /layouts/0/root/sources/outside'])
  assert.deepEqual(codes({ ...references, inputs: { ...references.inputs, git: { capability: 'demo.contributions.v1', history: six } } }),
    ['HISTORY_REQUEST /inputs/git/history'])
  assert.deepEqual(codes({ ...references, inputs: { ...references.inputs, indoor: { capability: 'history.envelope.v1', history: { ...six, maxItems: 72 } } } })
    .filter(code => code.startsWith('HISTORY_CAP')), ['HISTORY_CAP /inputs/indoor/history/maxItems'])
})

test('scales, paints and band fields are checked', () => {
  const noScale = chart({ sources: { a: indoor.series }, scales: { x: windowTime() }, axes: ['y'], summary: 'latest' },
    plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }))
  assert.deepEqual(codes(only(noScale)), ['SCALE_MISSING /layouts/0/root/axes', 'SCALE_MISSING /layouts/0/root/marks/0/y'])
  const badPaint = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    plot.line('a', 'at', 'value', { paint: 'neon', gaps: 'break' }))
  assert.deepEqual(codes(only(badPaint)), ['DEFINITION_MISSING /layouts/0/root/marks/0/paint'])
  const offBand = chart({ sources: { d: git.field('days') }, summary: 'sum',
    scales: { x: band('weekday', 53), y: band('weekday', 7), color: steps('count', [1], ['track', 'accent']) } },
    plot.rect('d', { x: 'weekIndex', y: 'weekday', color: 'count' }))
  assert.deepEqual(codes(only(offBand)), ['SCALE_FIELD /layouts/0/root/marks/0/x'])
  const paints = only({ ...contributions, scales: { ...contributions.scales, color: { kind: 'steps', field: 'count', thresholds: [1, 4], paints: ['track', 'accent'] } } })
  assert.equal(codes(paints)[0].split(' ')[0], 'INVALID_SHAPE', 'paints must be one more than thresholds')
  const descending = only({ ...temperature, scales: { ...temperature.scales, y: { kind: 'linear', domain: [5, -5] } } })
  assert.equal(codes(descending)[0].split(' ')[0], 'INVALID_SHAPE')
})

test('chart work is charged at the requested items and fails over budget', () => {
  // 400 samples drawn as points eight times is 3200 marks, past the 1600-mark development budget.
  const big = historyInput('indoor', 'history.sample.v1', { ...six, maxItems: 400 })
  const crowded = chart({ sources: { a: big.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    ...Array.from({ length: 8 }, () => plot.point('a', 'at', 'value', { paint: 'accent' })))
  const issues = validateManifest(only(crowded, { indoor: { capability: 'history.sample.v1', history: big.history } }), registry)
  assert.deepEqual(issues.map(issue => [issue.code, issue.phase]), [['COST_LIMIT', 'presentation']])
  const fine = chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' },
    ...Array.from({ length: 8 }, () => plot.point('a', 'at', 'value', { paint: 'accent' })))
  assert.deepEqual(validateManifest(only(fine), registry), [], '72 requested samples × 8 marks fits')
})

test('a chart can ask for a one-time reveal', () => {
  assert.deepEqual(validateManifest(only({ ...comparison, reveal: true }), registry), [])
  assert.equal(validateManifest(only({ ...comparison, reveal: 'once' }), registry)[0]?.code, 'INVALID_SHAPE')
})

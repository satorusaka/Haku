import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalJson, measureChartCost, standardRegistry, validateManifest } from '@haku/contracts/v3'
import {
  band, categories, chart, fit, gauge, historyInput, input, lineChart, plot, sparkline, stack, steps, value, verticalFade, widget, windowTime, zeroBased,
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
}, plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' }))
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
  assert.deepEqual(energy.marks[0], { type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'accent', emphasis: 'current' })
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

// ---- HAK-484 to HAK-486: bars on categories, ranges, tracks, emphasis, end dots, means, pills and parts ----
const rooms = input('rooms', 'sensor.number.v1', { multiple: { max: 6 } })
const week = historyInput('week', 'history.envelope.v1', { window: '7d', resolution: 'day', maxItems: 7 })
const today = historyInput('today', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25, compare: 'previous' })
const level = input('level', 'sensor.number.v1')
const grammar = widget('demo.grammar', '1.0.0', 'Grammar', [rooms, week, today, level], {
  '4x2': chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit('°C') }, axes: ['x'], currentLabel: 'pill', summary: 'latest' },
    plot.bar('r', { x: 'entry.name', y: 'value', baseline: 18, paint: 'accent', width: 30, cornerRadius: 4, squareBase: true, emphasis: { atLeast: 25.5 }, dividers: true })),
  '4x3': chart({ sources: { d: week.series }, scales: { x: windowTime(), y: fit('°C') }, axes: ['x'], currentLabel: 'pill', summary: 'extrema' },
    plot.bar('d', { x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'accent', width: { ratio: 0.5 }, cornerRadius: 'capsule', track: true, emphasis: 'current' })),
  '4x4': chart({ sources: { e: today.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x'], summary: 'sum' },
    plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', cornerRadius: 'capsule', emphasis: 'current', future: 'dots' }),
    plot.rule(plot.mean('e', 'delta'), 'secondary', '{value} AVG', { align: 'start' })),
  '2x2': chart({ sources: { m: rooms.entries }, scales: {}, summary: 'latest' },
    plot.parts('m', { value: 'value', paint: 'entry', shape: 'ring', gap: 4, center: { total: true, unit: 'kW' } })),
  '4x1': chart({ sources: { m: rooms.entries }, scales: {}, summary: 'latest' }, plot.parts('m', { value: 'value', paint: 'entry', shape: 'bar' })),
  '2x1': stack({ axis: 'vertical', gap: 4 }, value(today.summary.changePercent, { unit: '%', digits: 0 }), gauge(level.field('value'), { in: [0, 100], style: 'ticks' })),
})
const grammarOnly = (footprint, root) => ({ ...grammar, layouts: [{ footprint, root }] })

test('the new chart grammar validates and builds the JSON it documents', () => {
  assert.deepEqual(validateManifest(grammar), [])
  assert.deepEqual(grammar.layouts[1].root.marks[0], { type: 'bar', source: 'd', x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'accent',
    width: { ratio: 0.5 }, cornerRadius: 'capsule', track: true, emphasis: 'current' })
  assert.deepEqual(grammar.layouts[2].root.marks[1], { type: 'rule', axis: 'y', value: { stat: 'mean', source: 'e', field: 'delta' }, paint: 'secondary', label: '{value} AVG', labelAlign: 'start' })
  assert.deepEqual(grammar.inputs.today.history, { window: 'localDay', resolution: 'hour', maxItems: 25, compare: 'previous' })
  const line = plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break', endDot: true })
  assert.deepEqual(validateManifest(only(chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' }, line)), registry), [])
})

test('bars need an extent their scale can place, and emphasis, future dots and pills need what they draw on', () => {
  const on = (footprint, root) => validateManifest(grammarOnly(footprint, root)).map(issue => issue.code + ' ' + issue.path)
  const timeNoEnd = chart({ sources: { d: week.series }, scales: { x: windowTime(), y: fit() }, summary: 'extrema' }, plot.bar('d', { x: 'start', y: 'max.value', paint: 'accent' }))
  assert.deepEqual(on('4x2', timeNoEnd), ['BAR_EXTENT /layouts/0/root/marks/0/x2'])
  const categoryEnd = chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit() }, summary: 'latest' }, plot.bar('r', { x: 'entry.name', x2: 'entry.key', y: 'value', paint: 'accent' }))
  assert.deepEqual(on('4x2', categoryEnd), ['BAR_EXTENT /layouts/0/root/marks/0/x2'])
  const both = chart({ sources: { d: week.series }, scales: { x: windowTime(), y: fit() }, summary: 'extrema' },
    plot.bar('d', { x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', baseline: 0, paint: 'accent' }))
  assert.deepEqual(on('4x2', both), ['BAR_EXTENT /layouts/0/root/marks/0/baseline'])
  const gradient = chart({ sources: { d: week.series }, scales: { x: windowTime(), y: fit() }, paints: { wash: verticalFade('accent', 1, 0) }, summary: 'extrema' },
    plot.bar('d', { x: 'start', x2: 'end', y: 'max.value', paint: 'wash', emphasis: 'current' }))
  assert.deepEqual(on('4x2', gradient), ['INVALID_PAINT /layouts/0/root/marks/0/paint'])
  const futureOnCategory = chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit() }, summary: 'latest' }, plot.bar('r', { x: 'entry.name', y: 'value', paint: 'accent', future: 'dots' }))
  assert.deepEqual(on('4x2', futureOnCategory), ['SCALE_KIND /layouts/0/root/marks/0/future'])
  const pillNoAxis = chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit() }, currentLabel: 'pill', summary: 'latest' }, plot.bar('r', { x: 'entry.name', y: 'value', paint: 'accent' }))
  assert.deepEqual(on('4x2', pillNoAxis), ['AXIS_MISSING /layouts/0/root/currentLabel'])
  const lineOnCategory = chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit() }, summary: 'latest' }, plot.line('r', 'entry.name', 'value', { paint: 'accent', gaps: 'break' }))
  assert.deepEqual(on('4x2', lineOnCategory), ['SCALE_KIND /layouts/0/root/marks/0/x'])
  const offCategory = chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit() }, summary: 'latest' }, plot.bar('r', { x: 'entry.key', y: 'value', paint: 'accent' }))
  assert.deepEqual(on('4x2', offCategory), ['SCALE_FIELD /layouts/0/root/marks/0/x'])
  const textParts = chart({ sources: { r: rooms.entries }, scales: {}, summary: 'latest' }, plot.parts('r', { value: 'entry.name', paint: 'entry', shape: 'bar' }))
  assert.deepEqual(on('4x2', textParts), ['FIELD_TYPE /layouts/0/root/marks/0/value'])
})

test('the change against the previous period reads only from an input that compares (HAK-485)', () => {
  const plain = historyInput('today', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25 })
  const manifest = { ...grammarOnly('2x1', value(plain.summary.change)), inputs: { ...grammar.inputs, today: { capability: 'history.delta.v1', history: plain.history } } }
  assert.deepEqual(validateManifest(manifest).map(issue => issue.code + ' ' + issue.path), ['HISTORY_COMPARE /layouts/0/root/value'])
  assert.deepEqual(validateManifest(grammarOnly('2x1', value(today.summary.change))), [])
})

test('new marks are charged for everything they draw', () => {
  const sourceOf = () => ({ items: 25, history: 'delta' })
  const plain = measureChartCost({ ...grammar.layouts[2].root, marks: [{ type: 'bar', source: 'e', x: 'start', x2: 'end', y: 'delta', paint: 'accent' }] }, sourceOf)
  const dressed = measureChartCost({ ...grammar.layouts[2].root, marks: [{ ...grammar.layouts[2].root.marks[0], track: true, dividers: true }] }, sourceOf)
  assert.equal(dressed.expandedMarks - plain.expandedMarks, 25 * 3, 'a track, a divider and a future dot per bucket')
  const parts = measureChartCost(grammar.layouts[0 + 3].root, () => ({ items: 6 }))
  assert.equal(parts.expandedMarks, 7, 'six parts and the total')
  const ended = measureChartCost(chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' }, plot.line('a', 'at', 'value', { paint: 'accent', endDot: true })), () => ({ items: 72, history: 'sample' }))
  const bare = measureChartCost(chart({ sources: { a: indoor.series }, scales: { x: windowTime(), y: fit() }, summary: 'latest' }, plot.line('a', 'at', 'value', { paint: 'accent' })), () => ({ items: 72, history: 'sample' }))
  assert.equal(ended.expandedMarks - bare.expandedMarks, 2, 'the dot and its halo')
})

test('a chart reads the Owner\'s colour, goal and fixed scale from settings, checked like any setting (HAK-488)', async () => {
  const { chartWithSettings } = await import('@haku/contracts/v3')
  const { choiceSetting, numberSetting, setting, toggleSetting } = await import('@haku/sdk/v3')
  const days = historyInput('days', 'history.delta.v1', { window: 'local14d', resolution: 'day', maxItems: 14 })
  const settings = { colour: choiceSetting('Colour', 'blue', [{ value: 'blue', label: 'Blue' }, { value: 'accent', label: 'Key' }]), goal: numberSetting('Goal', 250, 0, 1000),
    fixed: toggleSetting('Fixed scale', false), high: numberSetting('High', 400, 0, 1000) }
  const drawn = chart({ sources: { d: days.series }, scales: { x: windowTime(), y: zeroBased('L', { fixed: { when: setting(settings, 'fixed'), min: 0, max: setting(settings, 'high') } }) }, summary: 'sum' },
    plot.bar('d', { x: 'start', x2: 'end', y: 'delta', paint: setting(settings, 'colour'), track: { cut: setting(settings, 'goal') }, emphasis: { atLeast: setting(settings, 'goal') } }),
    plot.rule(setting(settings, 'goal'), 'secondary'))
  const palette = { blue: { light: '#2f78ea', dark: '#5aa9ff' } }
  assert.deepEqual(validateManifest(widget('demo.goal', '1.0.0', 'Goal', [days], { '4x2': drawn }, settings, palette)), [])
  // A colour setting must offer paints only, and a number must read a number setting.
  const words = { ...settings, colour: choiceSetting('Colour', 'blue', [{ value: 'blue', label: 'Blue' }, { value: 'sky', label: 'Sky' }]) }
  assert.equal(validateManifest(widget('demo.goal', '1.0.0', 'Goal', [days], { '4x2': drawn }, words, palette))[0]?.code, 'INVALID_PAINT')
  const text = { ...settings, goal: { kind: 'text', label: 'Goal', default: '250' } }
  assert.equal(validateManifest(widget('demo.goal', '1.0.0', 'Goal', [days], { '4x2': drawn }, text, palette))[0]?.code, 'FIELD_TYPE')
  // The host reads them before drawing.
  const read = chartWithSettings(drawn, { colour: 'accent', goal: 200, fixed: true, high: 500 })
  assert.deepEqual([read.marks[0].paint, read.marks[0].track, read.marks[0].emphasis, read.marks[1].value, read.scales.y.domain, read.scales.y.fixed],
    ['accent', { cut: 200 }, { atLeast: 200 }, 200, [0, 500], undefined])
  assert.equal(chartWithSettings(drawn, { colour: 'blue', goal: 250, fixed: false, high: 500 }).scales.y.domain, 'includeZero', 'auto while the toggle is off')
})

test('an input may read another window at some sizes; each layout\'s chart is checked against its own (HAK-488)', async () => {
  const { historyRequestAt } = await import('@haku/contracts/v3')
  const meter = historyInput('meter', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25 },
    { footprints: { '4x4': { window: 'localMonth', resolution: 'day', maxItems: 31, compare: 'previous' } } })
  const bars = chart({ sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, summary: 'sum' },
    plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', future: 'dots' }))
  const manifest = widget('demo.usage', '1.0.0', 'Usage', [meter], { '4x2': bars, '4x4': stack({ axis: 'vertical' }, value(meter.summary.changePercent), bars) })
  assert.deepEqual(validateManifest(manifest), [])
  assert.equal(historyRequestAt(manifest.inputs.meter, '4x4').window, 'localMonth')
  assert.equal(historyRequestAt(manifest.inputs.meter, '4x2').window, 'localDay')
  // The change is only there at the size that compares.
  const wrong = widget('demo.usage', '1.0.0', 'Usage', [meter], { '4x2': stack({ axis: 'vertical' }, value(meter.summary.changePercent), bars), '4x4': bars })
  assert.equal(validateManifest(wrong)[0]?.code, 'HISTORY_COMPARE')
  const stray = { ...manifest, inputs: { meter: { ...manifest.inputs.meter, historyByFootprint: { '2x2': manifest.inputs.meter.history } } } }
  assert.equal(validateManifest(stray)[0]?.code, 'HISTORY_REQUEST')
})

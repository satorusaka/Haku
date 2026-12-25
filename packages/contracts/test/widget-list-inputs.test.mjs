import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignListUnits, combineList, generatedReport, isListInput, listAvailability, listReport, previewData, standardRegistry, stepDomain, validateManifest } from '@haku/contracts/widgets'

// HAK-481 and HAK-482: any capability but a calendar range reads several resources as a list of entries.
const errors = manifest => validateManifest(manifest).filter(item => item.severity === 'error').map(item => item.code + ' ' + item.path)
const widget = (inputs, root, extra = {}) => ({ formatVersion: 1, kind: 'widget', key: 'demo.list', release: '1.0.0', title: 'List', settings: {},
  inputs, layouts: [{ footprint: '4x2', root }], ...extra })
const lights = { lights: { capability: 'light.power.v1', multiple: { max: 4 } } }
const toggle = (value, input = 'lights') => ({ type: 'toggle', value: { ref: value }, action: { input, name: 'setPower' }, arg: 'isOn', label: 'Power' })
const repeat = (source, item) => ({ type: 'repeat', source: { ref: source }, limit: 4, item })

test('a list input repeats over its entries, each with the capability fields and entry', () => {
  const temps = { temps: { capability: 'sensor.number.v1', multiple: {} } }
  const row = { type: 'row', children: [
    { type: 'text', text: { ref: '$item.entry.name' } },
    { type: 'value', value: { ref: '$item.value' }, unit: { ref: '$item.unit' }, fallback: '—' },
    { type: 'rule', axis: 'horizontal', modifiers: [{ op: 'tone', index: { ref: '$item.entry.color' } }] },
  ] }
  assert.deepEqual(errors(widget(temps, repeat('temps.entries', row))), [])
  // The input as a whole is a list: its fields belong to the entries.
  assert.deepEqual(errors(widget(temps, { type: 'value', value: { ref: 'temps.value' } })), ['FIELD_MISSING /layouts/0/root/value'])
  assert.equal(isListInput(temps.temps), true)
  assert.equal(isListInput({ capability: 'calendar.range.v1', multiple: {} }), false)
  // A list input's max is bounded.
  assert.deepEqual(errors(widget({ temps: { capability: 'sensor.number.v1', multiple: { max: 40 } } }, repeat('temps.entries', row))),
    ['MULTIPLE_INPUT /inputs/temps/multiple/max'])
})

test('controls of a list input act on one entry, inside a repeat over its entries (HAK-482)', () => {
  assert.deepEqual(errors(widget(lights, repeat('lights.entries', toggle('$item.isOn')))), [])
  // Outside the repeat there is no one resource to command.
  assert.deepEqual(errors(widget(lights, toggle('lights.entries.0.isOn'))), ['ENTRY_CONTROL /layouts/0/root'])
  // A control in a repeat over another list still nests.
  const both = { ...lights, other: { capability: 'light.power.v1' } }
  assert.deepEqual(errors(widget(both, repeat('lights.entries', toggle('other.isOn', 'other')))), ['NESTED_CONTROL /layouts/0/root/item'])
  // The cell's value must be the entry's own.
  assert.deepEqual(errors(widget(both, repeat('lights.entries', toggle('other.isOn')))), ['ACTION_INPUT /layouts/0/root/item/value'])
  // The drawer has no entry to act on.
  const drawer = { sections: [{ rows: [{ kind: 'toggle', label: 'Power', value: { ref: 'lights.entries.0.isOn' }, action: { input: 'lights', name: 'setPower' }, arg: 'isOn' }] }] }
  assert.ok(errors(widget(lights, repeat('lights.entries', toggle('$item.isOn')), { drawer })).some(code => code.startsWith('MULTIPLE_INPUT /drawer')))
  // A combined calendar keeps taking no controls; a cover still fills one resource.
  const range = { capability: 'calendar.range.v1', multiple: {}, optional: true, range: { span: 'month', maxItems: 10 } }
  assert.deepEqual(errors(widget({ cal: range }, { type: 'rule', axis: 'horizontal' })), [])
})

test('a range in an entry cell reads its limits from the entry, and a stepper its domain', () => {
  const dimmers = { lights: { capability: 'light.power.v1', multiple: {} } }
  const level = { type: 'range', value: { ref: '$item.level' }, action: { input: 'lights', name: 'setLevel' }, arg: 'level', label: 'Level', min: 0, max: 100, step: 1 }
  assert.deepEqual(errors(widget(dimmers, repeat('lights.entries', level))), [])
  const node = { type: 'stepper', value: { ref: '$item.target' }, action: { input: 'c', name: 'setTarget' }, arg: 'target', label: 'T', domain: { min: { ref: '$item.min' }, max: { ref: '$item.max' }, step: { ref: '$item.step' } } }
  assert.equal(stepDomain(node, { target: 20, min: 10, max: 30, step: 0.5 })?.at(2), 11)
})

test('charts take a list input\'s entries as items, or one series per entry with each', () => {
  const batteries = { b: { capability: 'sensor.number.v1', multiple: {} } }
  const bars = { type: 'chart', sources: { b: { ref: 'b.entries' } }, scales: { x: { kind: 'band', field: 'entry.index', count: 8 }, y: { kind: 'linear', domain: [0, 100] } },
    marks: [{ type: 'point', source: 'b', x: 'entry.index', y: 'value', paint: 'accent' }], summary: 'latest' }
  assert.deepEqual(errors(widget(batteries, bars)), [])
  const history = { window: '24h', resolution: 'hour', maxItems: 24 }
  const temps = { t: { capability: 'history.sample.v1', history, multiple: { max: 4 } } }
  const compare = each => ({ type: 'chart', sources: { t: { ref: 't.entries', each } }, scales: { x: { kind: 'time', domain: 'window' }, y: { kind: 'linear', domain: 'fit' } },
    marks: [{ type: 'line', source: 't', x: 'at', y: 'value', paint: 'entry', gaps: 'break' }], legend: 'latest', summary: 'compare' })
  assert.deepEqual(errors(widget(temps, compare('samples'))), [])
  assert.deepEqual(errors(widget(temps, compare('window'))), ['CHART_EACH /layouts/0/root/sources/t/each'])
  // The entry paint needs a source with each.
  const single = { t: { capability: 'history.sample.v1', history } }
  const plain = { ...compare(undefined), sources: { t: { ref: 't.samples' } } }
  assert.deepEqual(errors(widget(single, plain)), ['DEFINITION_MISSING /layouts/0/root/marks/0/paint'])
})

test('a list report names, colours and orders entries, with the Owner\'s overrides and unit checks', () => {
  const report = listReport([
    { key: 'a', name: 'Kitchen', report: { value: 21, unit: '°C' }, availability: 'ready' },
    { key: 'b', name: 'Hall', report: null, availability: 'unavailable' },
    { key: 'c', name: 'Loft', report: { value: 70, unit: '°F' }, availability: 'stale' },
  ], { b: { name: 'Landing', color: 'teal' } })
  assert.deepEqual(report.entries.map(entry => entry.entry), [
    { key: 'a', name: 'Kitchen', color: 'amber', index: 0, availability: 'ready' },
    { key: 'b', name: 'Landing', color: 'teal', index: 1, availability: 'unavailable' },
    { key: 'c', name: 'Loft', color: 'red', index: 2, availability: 'stale' },
  ])
  assert.equal(report.entries[0].value, 21)
  assert.equal(report.mixedUnits, true)
  assert.equal(listAvailability(report), 'ready')
  const power = alignListUnits(listReport([
    { key: 'a', name: 'A', report: { value: 500, unit: 'W' }, availability: 'ready' },
    { key: 'b', name: 'B', report: { value: 1.2, unit: 'kW' }, availability: 'ready' },
  ]))
  assert.deepEqual(power.entries.map(entry => [entry.value, entry.unit]), [[500, 'W'], [1200, 'W']])
  assert.equal(power.mixedUnits, undefined)
})

test('a list input\'s preview is { entries } in the same shape, checked per entry', () => {
  const temps = { temps: { capability: 'sensor.number.v1', multiple: {} } }
  const row = { type: 'text', text: { ref: '$item.entry.name' } }
  const entry = (index, extra = {}) => ({ value: 20 + index, unit: '°C', digits: 1, entry: { key: 'r' + index, name: 'Room ' + index, color: 'blue', index, availability: 'ready' }, ...extra })
  const good = { reports: { temps: { entries: [entry(0), entry(1)] } } }
  assert.deepEqual(errors(widget(temps, repeat('temps.entries', row), { preview: good })), [])
  const bad = { reports: { temps: { entries: [entry(0, { value: 'warm' })] } } }
  assert.deepEqual(errors(widget(temps, repeat('temps.entries', row), { preview: bad })), ['REPORT_INVALID /preview/reports/temps/entries/0/value'])
  const generated = generatedReport(temps.temps, 'temps', standardRegistry, 0, 'UTC')
  assert.equal(generated.entries.length, 2)
  assert.deepEqual(previewData(widget(temps, repeat('temps.entries', row)), '4x2', standardRegistry).generated, ['temps'])
})

test('a repeat sorts, counts and sums its items, and its leading reads the summary (HAK-490)', () => {
  const temps = { temps: { capability: 'sensor.number.v1', multiple: {} } }
  const settings = { order: { kind: 'choice', label: 'Sort', default: 'ascending', options: [{ value: 'ascending', label: 'Lowest first' }, { value: 'none', label: 'As ordered' }] } }
  const heading = { type: 'row', children: [{ type: 'value', value: { ref: '$list.count' } }, { type: 'value', value: { ref: '$list.mean' } }] }
  const summarised = { ...repeat('temps.entries', { type: 'value', value: { ref: '$list.total' } }), sort: { by: 'value', order: { ref: '$settings.order' } },
    count: [{ field: { ref: '$item.value' }, below: 20 }], sum: 'value', leading: heading }
  assert.deepEqual(errors(widget(temps, summarised, { settings })), [])
  assert.deepEqual(errors(widget(temps, { ...summarised, sort: { by: 'unit', order: 'descending' }, sum: 'entry' }, { settings })),
    ['SORT_FIELD /layouts/0/root/sort/by', 'SUM_FIELD /layouts/0/root/sum'])
  // Without count or sum there is no summary to read, in the leading or the items.
  assert.deepEqual(errors(widget(temps, { ...repeat('temps.entries', { type: 'rule', axis: 'horizontal' }), leading: heading })),
    ['SCOPE_INVALID /layouts/0/root/leading/children/0/value', 'SCOPE_INVALID /layouts/0/root/leading/children/1/value'])
  assert.deepEqual(errors(widget(temps, { ...repeat('temps.entries', { type: 'rule', axis: 'horizontal' }), axis: 'horizontal', columns: 2 })),
    ['REPEAT_COLUMNS /layouts/0/root/columns'])
})

const updates = { name: 'demo.updates.v1', report: { type: 'object', required: ['host', 'count', 'checkedAt', 'items'], properties: {
  host: { type: 'string', maxLength: 32 }, count: { type: 'number' }, checkedAt: { type: 'string', maxLength: 32, nullable: true },
  items: { type: 'array', maxItems: 3, items: { type: 'object', required: ['id', 'size'], properties: { id: { type: 'string', maxLength: 32 }, size: { type: 'number' } } } },
} }, actions: { update: { args: { type: 'object', required: ['id'], properties: { id: { type: 'string', maxLength: 32 } } } } } }
const combined = (combine = { host: 'first', count: 'sum', checkedAt: 'max', items: { by: ['size', 'id'], descending: true } }) =>
  ({ servers: { capability: updates.name, multiple: { max: 4, combine } } })
const withUpdates = { ...standardRegistry, [updates.name]: updates }
const problems = manifest => validateManifest(manifest, withUpdates).filter(item => item.severity === 'error').map(item => item.code + ' ' + item.path)

test('combine reads several resources as one: totals, and one sorted list whose rows know their resource (HAK-672)', () => {
  const from = (key, report) => ({ key, name: key, report, availability: report ? 'ready' : 'unavailable' })
  const report = combineList(listReport([
    from('a', { host: 'a', count: 2, checkedAt: '2026-12-26T01:00:00Z', items: [{ id: 'web', size: 1 }, { id: 'db', size: 9 }] }),
    from('b', { host: 'b', count: 3, checkedAt: null, items: [{ id: 'web', size: 5 }, { id: 'api', size: 1 }] }),
    from('c', null),
  ]), combined().servers, updates.report)
  assert.deepEqual({ ...report.all, items: report.all.items.map(item => [item.entry.key, item.id]) },
    // The capability's own limit holds for the joined list too.
    { host: 'a', count: 5, checkedAt: '2026-12-26T01:00:00Z', items: [['a', 'db'], ['b', 'web'], ['a', 'web']] })
  assert.deepEqual([report.picked, report.missing], [3, 1])
  // Each item is sent once: the entries keep the numbers and leave the joined list out.
  assert.deepEqual(report.entries.map(({ entry, ...own }) => Object.keys(own)), [['host', 'count', 'checkedAt'], ['host', 'count', 'checkedAt'], []])
  const plain = listReport([from('a', null)])
  assert.equal(combineList(plain, { multiple: { max: 4 } }, updates.report), plain)
})

test('a row of a joined list has a button for its own resource', () => {
  const button = { type: 'button', action: { input: 'servers', name: 'update' }, args: { id: { ref: '$item.id' } }, label: 'Update' }
  const list = (source, extra = {}) => ({ type: 'fitList', source: { ref: source }, limit: 3, key: { ref: '$item.id' }, overflow: 'page', row: button, ...extra })
  const total = { type: 'value', value: { ref: 'servers.all.count' } }
  assert.deepEqual(problems(widget(combined(), { type: 'column', children: [total, list('servers.all.items', { row: { type: 'text', text: { ref: '$item.entry.name' } } })] })), [])
  assert.deepEqual(problems(widget(combined(), list('servers.all.items'))), [])
  // The entries leave the joined field out, and a field that isn't combined isn't under `all`.
  assert.deepEqual(problems(widget(combined({ count: 'sum' }), { type: 'value', value: { ref: 'servers.all.host' } })), ['FIELD_MISSING /layouts/0/root/value'])
})

test('combine takes only fields its rules fit', () => {
  const at = combine => problems(widget(combined(combine), { type: 'value', value: { ref: 'servers.picked' } }))
  assert.deepEqual(at({ count: 'sum' }), [])
  for (const [key, rule] of [['host', 'sum'], ['items', 'max'], ['count', { by: ['id'] }], ['items', { by: ['nope'] }], ['nope', 'first']])
    assert.deepEqual(at({ [key]: rule }), ['MULTIPLE_INPUT /inputs/servers/multiple/combine/' + key])
})

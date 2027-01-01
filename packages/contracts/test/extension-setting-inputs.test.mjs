// The inputs an extension can ask for besides text, numbers and lists to search (HAK-842).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  connectionSettingDefault, connectionSettingValueIssue, dateLimit, parseConnectionSettingValue, parseSettingFields, readListItems, settingFieldIssues, settingSearch, settingValueText,
  v1ExtensionManifestSchema, visibleSettings,
} from '../src/index.ts'

const manifest = settings => ({
  formatVersion: 1, id: 'example.trips', title: 'Trips', repository: 'example/trips', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { settings }, runtime: { module: { path: 'runtime/module.js', sha256: 'a'.repeat(64) } },
})
const problems = setting => {
  const result = v1ExtensionManifestSchema.safeParse(manifest([{ key: 'a', label: 'A', ...setting }]))
  return result.success ? [] : result.error.issues.map(issue => `${issue.path.slice(3).join('/')}: ${issue.message}`)
}
const options = [{ value: 'mon', label: 'Mon' }, { value: 'tue', label: 'Tue' }, { value: 'wed', label: 'Wed' }]
const flight = [
  { key: 'number', label: 'Flight number', placeholder: 'SQ322', maxLength: 8 },
  { key: 'date', label: 'Leaves on', type: 'date', min: 'today', max: { days: 360 } },
]
const today = '2027-01-01'

test('a manifest declares every input', () => {
  for (const setting of [
    { type: 'date', min: 'today', max: { days: 360 } }, { type: 'date', min: '2027-01-01', max: '2027-12-31' }, { type: 'dateRange', min: { days: -7 } },
    { type: 'time', default: '07:30' }, { type: 'timeRange', default: { start: '22:00', end: '07:00' } }, { type: 'duration', min: 5, max: 1440, step: 5, default: 90 },
    { type: 'color', default: '#0e9f6e' }, { type: 'choice', multiple: true, options, default: ['mon', 'wed'] },
    { type: 'choice', search: true, required: false, placeholder: 'Find a speaker' }, { type: 'number', slider: true, min: 0, max: 100, unit: '%' },
    { type: 'text', multiline: true, maxLength: 500 }, { type: 'text', placeholder: 'SQ322' },
    { type: 'choices', maxItems: 50, required: false, item: 'flight', fields: flight },
    { type: 'list', maxItems: 12, required: false, item: 'bin', fields: [{ key: 'name', label: 'Name' }, { key: 'color', label: 'Colour', type: 'color', required: false }] },
  ]) assert.deepEqual(problems(setting), [], JSON.stringify(setting))
})

test('an input declares only what belongs to it', () => {
  const refused = (setting, message) => assert.match(problems(setting).join('\n'), message, JSON.stringify(setting))
  refused({ type: 'date', min: 5 }, /min: .*date/)
  refused({ type: 'number', min: 'today' }, /min: .*number/)
  refused({ type: 'date', min: { days: 5 }, max: 'today' }, /max: max is before min/)
  refused({ type: 'date', step: 1 }, /step/)
  refused({ type: 'time', default: '7:30' }, /default/)
  refused({ type: 'timeRange', default: { start: '22:00', end: '22:00' } }, /default/)
  refused({ type: 'color', default: 'green' }, /default/)
  refused({ type: 'choice', multiple: true, options, default: ['fri'] }, /default/)
  refused({ type: 'number', multiple: true }, /multiple/)
  refused({ type: 'choice', search: true, options, required: false }, /options/)
  refused({ type: 'choice', search: true }, /required/)
  refused({ type: 'number', slider: true, min: 0 }, /slider/)
  refused({ type: 'text', multiline: true, secret: true }, /multiline/)
  refused({ type: 'list', maxItems: 3, required: false, fields: flight }, /item/)
  refused({ type: 'list', maxItems: 3, required: false, item: 'bin' }, /fields/)
  refused({ type: 'list', required: false, item: 'bin', fields: flight }, /maxItems/)
  refused({ type: 'list', maxItems: 3, item: 'flight', fields: flight }, /required/)
  refused({ type: 'choices', maxItems: 3, item: 'flight', fields: flight }, /required/)
  refused({ type: 'text', fields: flight, item: 'flight' }, /fields/)
  const fields = (...list) => ({ type: 'list', maxItems: 3, required: false, item: 'bin', fields: list })
  refused(fields({ key: 'id', label: 'ID' }), /id/)
  refused(fields(flight[0], flight[0]), /distinct/)
  refused(fields({ key: 'password', label: 'Password', secret: true }), /secret/)
  refused(fields({ key: 'place', label: 'Place', type: 'location' }), /type/)
  refused(fields({ key: 'speaker', label: 'Speaker', type: 'text', search: true }), /search/)
  refused(fields({ key: 'name', label: 'Name', visibleWhen: { key: 'kind', equals: 'x' } }), /Declare kind/)
  refused(fields(...Array.from({ length: 7 }, (_, index) => ({ key: `f${index}`, label: 'F' }))), /fields/)
})

test('values are checked against their input', () => {
  const good = (setting, ...values) => { for (const value of values) assert.equal(connectionSettingValueIssue({ label: 'A', ...setting }, value, { today }), undefined, `${setting.type} ${value}`) }
  const bad = (setting, ...values) => { for (const value of values) assert.ok(connectionSettingValueIssue({ label: 'A', ...setting }, value, { today }), `${setting.type} ${value}`) }
  good({ type: 'date' }, '2027-02-12', '2028-02-29'); bad({ type: 'date' }, '2027-02-29', '12 Feb', '2027-2-12')
  const limited = { type: 'date', min: 'today', max: { days: 360 } }
  good(limited, '2027-01-01', '2027-12-27'); bad(limited, '2026-12-31', '2027-12-28')
  good({ type: 'dateRange' }, '2027-02-12/2027-02-21', '2027-02-12/2027-02-12'); bad({ type: 'dateRange' }, '2027-02-21/2027-02-12', '2027-02-12', '2027-02-12/')
  bad({ type: 'dateRange', min: 'today' }, '2026-12-31/2027-01-04')
  good({ type: 'time' }, '00:00', '23:59'); bad({ type: 'time' }, '24:00', '7:30', '07:30:00')
  good({ type: 'timeRange' }, '22:00/07:00', '09:00/17:30'); bad({ type: 'timeRange' }, '22:00/22:00', '22:00')
  const long = { type: 'duration', min: 5, max: 1440, step: 5 }
  good(long, '90'); bad(long, '92', '0', '1h', '1.5', '2000')
  good({ type: 'color' }, '#0e9f6e'); bad({ type: 'color' }, '#FFF', 'red', '#0E9F6E')
  const days = { type: 'choice', multiple: true, options }
  good(days, '["mon","wed"]', '[]'); bad(days, '["fri"]', '["mon","mon"]', 'mon')
  const speaker = { type: 'choice', search: true }
  good(speaker, '{"value":"s1","label":"Living room"}'); bad(speaker, 's1', '{"value":"s1"}')
  good({ type: 'text', multiline: true }, 'Shoes off.\nWi-Fi is on the fridge.'); bad({ type: 'text' }, 'two\nlines'); bad({ type: 'text', multiline: true }, 'a\u0007b')
})

test('a saved date may pass: limits only hold for what changed', () => {
  const setting = { label: 'Leaves on', type: 'date', min: 'today' }
  assert.equal(connectionSettingValueIssue(setting, '2026-12-01', { today, stored: '2026-12-01' }), undefined)
  assert.match(connectionSettingValueIssue(setting, '2026-12-02', { today, stored: '2026-12-01' }), /on or after 2027-01-01/)
  const list = { label: 'Trips', type: 'list', maxItems: 2, item: 'trip', fields: [{ key: 'name', label: 'Name', required: true }, { key: 'date', label: 'Leaves on', type: 'date', min: 'today', required: true }] }
  const items = date => JSON.stringify([{ id: 't1', fields: { name: 'Bali', date } }])
  assert.equal(connectionSettingValueIssue(list, items('2026-12-01'), { today, stored: items('2026-12-01') }), undefined)
  assert.match(connectionSettingValueIssue(list, items('2026-12-02'), { today, stored: items('2026-12-01') }), /on or after/)
  assert.equal(dateLimit({ days: 31 }, today), '2027-02-01')
})

test('the items of a list are checked field by field', () => {
  const list = { label: 'Bins', type: 'list', maxItems: 2, item: 'bin', fields: [{ key: 'name', label: 'Name', required: true }, { key: 'every', label: 'Every', type: 'number', min: 1, required: true, default: 1 }, { key: 'color', label: 'Colour', type: 'color', required: false }] }
  const check = items => connectionSettingValueIssue(list, JSON.stringify(items), { today })
  assert.equal(check([{ id: 'b1', fields: { name: 'Recycling', every: '2' } }]), undefined)
  assert.match(check([{ id: 'b1', fields: { every: '2' } }]), /Enter Name/)
  assert.match(check([{ id: 'b1', fields: { name: 'Food', every: '0' } }]), /at least 1/)
  assert.ok(check([{ id: 'b1', fields: { name: 'Food', other: 'x' } }]))
  assert.ok(check([{ id: 'b1', fields: { name: 'A' } }, { id: 'b1', fields: { name: 'B' } }]), 'ids are distinct')
  assert.match(check(['b1', 'b2', 'b3'].map(id => ({ id, fields: { name: id } }))), /at most 2/)
  assert.equal(readListItems('nope'), undefined)
})

test('a module reads each value in its own shape', () => {
  const parse = (setting, value) => parseConnectionSettingValue(setting, value)
  assert.deepEqual(parse({ type: 'dateRange' }, '2027-02-12/2027-02-21'), { start: '2027-02-12', end: '2027-02-21' })
  assert.deepEqual(parse({ type: 'timeRange' }, '22:00/07:00'), { start: '22:00', end: '07:00' })
  assert.equal(parse({ type: 'duration' }, '90'), 90)
  assert.equal(parse({ type: 'date' }, '2027-02-12'), '2027-02-12')
  assert.deepEqual(parse({ type: 'choice', multiple: true }, '["mon"]'), ['mon'])
  assert.deepEqual(parse({ type: 'choice', search: true }, '{"value":"s1","label":"Living room"}'), { value: 's1', label: 'Living room' })
  const fields = [{ key: 'name', label: 'Name' }, { key: 'every', label: 'Every', type: 'number', default: 1 }, { key: 'color', label: 'Colour', type: 'color', required: false }]
  assert.deepEqual(parse({ type: 'list', fields }, '[{"id":"b1","fields":{"name":"Food"}}]'), [{ id: 'b1', name: 'Food', every: 1, color: null }])
  assert.deepEqual(parseSettingFields(flight, { number: 'TR805', date: '2027-02-12' }), { number: 'TR805', date: '2027-02-12' })
})

test('a field shows only while its condition holds, and is then not asked for', () => {
  const declared = [
    { key: 'version', label: 'Version', type: 'choice', options: [{ value: '2' }, { value: '3' }], required: true },
    { key: 'user', label: 'User name', required: true, visibleWhen: { key: 'version', equals: '2' } },
    { key: 'key', label: 'API key', required: true, visibleWhen: { key: 'version', equals: '3' } },
  ]
  const shown = values => visibleSettings(declared, values).map(setting => setting.key)
  assert.deepEqual(shown({}), ['version'])
  assert.deepEqual(shown({ version: '3' }), ['version', 'key'])
  assert.deepEqual(settingFieldIssues(declared, { version: '2' }), [{ key: 'user', message: 'Enter User name.' }])
  assert.deepEqual(settingFieldIssues(declared, { version: '2', user: 'me', key: 'left over' }), [])
  const loop = [{ key: 'a', label: 'A', visibleWhen: { key: 'b', equals: '' } }, { key: 'b', label: 'B', visibleWhen: { key: 'a', equals: '' } }]
  assert.deepEqual(visibleSettings(loop, {}), [])
})

test('defaults travel as text', () => {
  assert.equal(connectionSettingDefault({ label: 'A', type: 'timeRange', default: { start: '22:00', end: '07:00' } }), '22:00/07:00')
  assert.equal(connectionSettingDefault({ label: 'A', type: 'choice', multiple: true, options, default: ['mon'] }), '["mon"]')
  assert.equal(connectionSettingDefault({ label: 'A', type: 'number', slider: true, min: 10, max: 20 }), '10')
  assert.equal(connectionSettingDefault({ label: 'A', type: 'date' }), '')
})

test('a value in the module’s shape turns into the text that travels', () => {
  const fields = [{ key: 'name', label: 'Name' }, { key: 'every', label: 'Every', type: 'number' }, { key: 'away', label: 'Away', type: 'dateRange', required: false }]
  assert.equal(settingValueText({ type: 'timeRange' }, { start: '22:00', end: '07:00' }), '22:00/07:00')
  assert.equal(settingValueText({ type: 'choice', multiple: true }, ['mon']), '["mon"]')
  assert.equal(settingValueText({ type: 'number' }, 5), '5')
  const text = settingValueText({ type: 'list', fields }, [{ name: 'Food', every: 2, away: null }, { id: 'b2', name: 'Paper', every: 1 }])
  assert.deepEqual(JSON.parse(text), [{ id: 'item1', fields: { name: 'Food', every: '2' } }, { id: 'b2', fields: { name: 'Paper', every: '1' } }])
})

const airport = (key, label) => ({ key, label, type: 'choice', search: true, placeholder: 'City or airport' })
const forms = [
  { key: 'number', label: 'Flight number', fields: flight },
  { key: 'route', label: 'Route', fields: [airport('from', 'From'), airport('to', 'To'), { key: 'date', label: 'Leaves on', type: 'date' }], swap: ['from', 'to'] },
]
const osaka = { value: 'KIX', label: 'Osaka', detail: 'Kansai', code: 'KIX' }

test('a list can offer several forms, look things up by itself and search inside a form', () => {
  const flights = { type: 'choices', maxItems: 50, required: false, item: 'flight' }
  assert.deepEqual(problems({ ...flights, find: 'auto', forms }), [])
  assert.deepEqual(problems({ type: 'list', maxItems: 5, required: false, item: 'trip', fields: [airport('to', 'To')] }), [])
  assert.match(problems({ ...flights, forms, fields: flight })[0], /^forms: /)
  assert.match(problems({ ...flights, type: 'list', forms }).join(), /forms: Only a choices/)
  assert.match(problems({ ...flights, forms: [forms[0], forms[0]] })[0], /^forms: /)
  assert.match(problems({ ...flights, forms: [{ ...forms[1], swap: ['from', 'date'] }] })[0], /^forms\/0\/swap: /)
  assert.match(problems({ type: 'choices', maxItems: 5, required: false, find: 'auto' })[0], /^find: /)
  assert.match(problems({ ...flights, item: undefined, forms })[0], /^item: /)
})

test('a search names the form and the field it is for, and reaches the module checked', () => {
  const flights = { key: 'flights', label: 'Flights', type: 'choices', forms }
  const ask = (setting, request) => settingSearch(setting, request, today)
  assert.deepEqual(ask(flights, { form: 'route', field: 'to', query: 'osa' }), { request: { query: 'osa', form: 'route', field: 'to', fields: {} }, issues: [] })
  assert.deepEqual(ask(flights, { form: 'route', fields: { from: JSON.stringify({ value: 'SIN', label: 'Singapore' }), to: JSON.stringify(osaka), date: '2027-02-12' } }).request.fields,
    { from: { value: 'SIN', label: 'Singapore' }, to: osaka, date: '2027-02-12' })
  assert.deepEqual(ask(flights, { form: 'number', fields: { number: 'TR805' } }).issues, [{ key: 'date', message: 'Choose a date.' }])
  // Without forms there is no form to name, and only a field with a search can be searched.
  assert.deepEqual(ask({ key: 'stops', label: 'Stops', type: 'choices' }, { query: 'blk' }).request, { query: 'blk', form: null, field: null, fields: {} })
  assert.deepEqual(ask({ key: 'trips', label: 'Trips', type: 'list', fields: [airport('to', 'To')] }, { field: 'to', query: 'o' }).request, { query: 'o', form: null, field: 'to', fields: {} })
  for (const [setting, request] of [[flights, { form: 'train' }], [flights, {}], [flights, { form: 'number', field: 'number' }], [{ key: 'trips', label: 'Trips', type: 'list', fields: flight }, {}], [{ key: 'a', label: 'A' }, {}]])
    assert.equal(ask(setting, request), undefined)
})

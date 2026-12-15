import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonicalJson, isComplication, isWidget, parseManifest, resolveComplication, validateManifest, worstCaseComplication, standardRegistry,
} from '@haku/contracts/v3'
import sunset from '../../../examples/widget-v3/sunset.ts'
import date from '../../../examples/widget-v3/date.ts'
import readout from '../../../examples/widget-v3/readout.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const edit = (base, change) => { const copy = structuredClone(base); change(copy); return copy }
const sg = { locale: 'en-GB', timeZone: 'Asia/Singapore', hourCycle: 'h23' }
// 12 December 2026, 10:09:30 in Singapore: the lab's fixture clock.
const now = new Date('2026-12-12T02:09:30Z')

test('the Sunset and Date references build from the public SDK and validate', () => {
  for (const manifest of [sunset, date]) {
    assert.deepEqual(validateManifest(manifest), [])
    assert.equal(manifest.kind, 'complication')
    assert.ok(isComplication(manifest) && !isWidget(manifest))
    const { manifest: parsed, diagnostics } = parseManifest(canonicalJson(manifest))
    assert.deepEqual(diagnostics, [])
    assert.deepEqual(parsed, JSON.parse(canonicalJson(manifest)))
  }
  assert.equal(sunset.shape, 'inline')
  assert.equal(date.shape, 'text')
  assert.equal(readout.kind, 'widget')
})

test('every package declares its kind, and nothing is guessed', () => {
  const { kind, ...missing } = readout
  assert.equal(kind, 'widget')
  assert.deepEqual(codes(missing), ['PACKAGE_KIND /kind'])
  assert.deepEqual(codes({ ...readout, kind: 'cover' }), ['PACKAGE_KIND /kind'])
  // A widget body under the complication kind, and the reverse, fail structurally.
  assert.ok(codes({ ...readout, kind: 'complication' }).length > 0)
  assert.ok(codes({ ...sunset, kind: 'widget' }).length > 0)
})

test('each broken complication fails validation with its own code', () => {
  const cases = [
    [edit(sunset, m => { m.shape = 'value' }), 'COMPLICATION_SHAPE /shape'],
    [edit(sunset, m => { delete m.content.icon }), 'COMPLICATION_ICON /content/icon'],
    [edit(date, m => { m.content.icon = 'calendar_today' }), 'COMPLICATION_ICON /content/icon'],
    [edit(sunset, m => { delete m.content.spoken }), 'COMPLICATION_TEXT_REQUIRED /content/spoken'],
    [edit(sunset, m => { delete m.content.short }), 'COMPLICATION_TEXT_REQUIRED /content/short'],
    [edit(sunset, m => { m.content.short = [{ format: 'time', value: { ref: '$sun.nextSetting' } }] }), 'COMPLICATION_SHORT_SCOPE /content/short/0'],
    [edit(sunset, m => { m.content.text = ['Sunset this evening at ', { format: 'time', value: { ref: '$sun.nextSetting' } }] }), 'COMPLICATION_TEXT_LENGTH /content/text'],
    [edit(date, m => { m.content.text = ['Wednesday, the ', { ref: '$clock.day' }] }), 'COMPLICATION_TEXT_LENGTH /content/text'],
    [edit(date, m => { m.content.short = ['Today is ', { ref: '$clock.day' }] }), 'COMPLICATION_TEXT_LENGTH /content/short'],
    [edit(sunset, m => { m.content.text = [{ ref: '$env.zoom' }] }), 'SCOPE_INVALID /content/text/0'],
    [edit(sunset, m => { m.content.text = [{ ref: '$clock.secondAngle' }] }), 'FIELD_MISSING /content/text/0'],
    [edit(sunset, m => { m.content.text = [{ ref: '$sun.noon' }] }), 'FIELD_MISSING /content/text/0'],
    [edit(date, m => { m.content.text = [{ format: 'weekday', value: { ref: '$clock.day' } }] }), 'FIELD_TYPE /content/text/0/value'],
  ]
  for (const [manifest, expected] of cases) assert.deepEqual(codes(manifest), [expected], expected)
})

const sensor = {
  formatVersion: 3, kind: 'complication', key: 'demo.indoor', release: '1.0.0', title: 'Indoor', shape: 'inline',
  inputs: { sensor: { capability: 'sensor.number.v1' } }, settings: {},
  content: {
    icon: 'device_thermostat', text: [{ format: 'number', value: { ref: 'sensor.value' }, digits: 1 }, '°'],
    spoken: ['Indoor ', { format: 'number', value: { ref: 'sensor.value' }, digits: 1 }, ' degrees'], short: ['Indoor'],
  },
}

test('complications read their own inputs, bounded, and may tap a declared command', () => {
  assert.deepEqual(codes(sensor), [])
  assert.deepEqual(codes(edit(sensor, m => { m.content.text = [{ ref: 'sensor.value' }] })), ['FIELD_TYPE /content/text/0'])
  assert.deepEqual(codes(edit(sensor, m => { m.content.text = [{ ref: 'sensor.missing' }] })), ['FIELD_MISSING /content/text/0'])
  // An unbounded unit string can't be proved to fit in a slot.
  assert.deepEqual(codes(edit(sensor, m => { m.content.text = [{ ref: 'sensor.unit' }] })), ['COMPLICATION_TEXT_LENGTH /content/text'])
  assert.deepEqual(codes(edit(sensor, m => { m.content.short = [{ format: 'number', value: { ref: 'sensor.value' } }] })),
    ['COMPLICATION_SHORT_SCOPE /content/short/0'])
  assert.deepEqual(codes(edit(sensor, m => { m.inputs.sensor.history = { window: '24h', resolution: 'hour', maxItems: 24 } })),
    ['COMPLICATION_INPUT /inputs/sensor'])
  assert.ok(codes(edit(sensor, m => { m.inputs.sensor.capability = 'demo.unknown.v1' })).includes('UNKNOWN_CAPABILITY /inputs/sensor/capability'))

  const light = {
    ...sensor, key: 'demo.lamp', inputs: { light: { capability: 'light.power.v1' } },
    content: { icon: 'lightbulb', text: ['Lamp'], spoken: ['Lamp'], short: ['Lamp'] },
  }
  assert.deepEqual(codes({ ...light, tap: { action: { input: 'light', name: 'setPower' }, args: { isOn: true } } }), [])
  assert.deepEqual(codes({ ...light, tap: { action: { input: 'light', name: 'setLevel' }, args: { on: true } } }), ['ACTION_ARGUMENT /tap'])
  assert.deepEqual(codes({ ...light, tap: { action: { input: 'light', name: 'explode' } } }), ['ACTION_ARGUMENT /tap'])
})

test('the host resolves content in the household format and falls back to the short form', () => {
  const sun = { nextRising: '2026-12-12T22:58:22Z', nextSetting: '2026-12-12T11:00:45Z' }
  const read = ref => ref.startsWith('$sun.') ? sun[ref.slice(5)] : undefined
  assert.deepEqual(resolveComplication(sunset, read, now, sg),
    { shape: 'inline', icon: 'wb_twilight', text: '19:00', label: 'Sunset', spoken: 'Sunset at 19:00', short: 'Sunset', unavailable: false })
  assert.equal(resolveComplication(sunset, read, now, { ...sg, hourCycle: 'h12' }).text, '7:00 pm')
  // Polar night: no sunset to show, so the face shows "Sunset" faded rather than a blank slot.
  const polar = resolveComplication(sunset, () => undefined, now, sg)
  assert.equal(polar.unavailable, true)
  assert.equal(polar.short, 'Sunset')

  assert.deepEqual(resolveComplication(date, () => undefined, now, sg),
    { shape: 'text', text: 'Sat 12', label: 'Dec', spoken: 'Sat 12 Dec', short: '12', unavailable: false })
  assert.equal(resolveComplication(sensor, ref => ref === 'sensor.value' ? 22.84 : undefined, now, sg).text, '22.8°')
})

test('worst-case content fills every binding with its widest value, for slot measurement', () => {
  assert.deepEqual(worstCaseComplication(sunset, standardRegistry),
    { shape: 'inline', icon: 'wb_twilight', text: '12:58 pm', label: 'Sunset', spoken: 'Sunset at 12:58 pm', short: 'Sunset', unavailable: false })
  const worstDate = worstCaseComplication(date, standardRegistry)
  assert.equal(worstDate.text, 'Wed 28')
  assert.equal(worstDate.label, 'Sept')
  assert.equal(worstCaseComplication(sensor, standardRegistry).text, '888888.8°')
})

test('widgets may read the host $sun scope too', () => {
  const root = { type: 'value', value: { ref: '$sun.nextSetting' }, format: 'time', fallback: '—' }
  const manifest = edit(readout, m => { m.layouts = [{ footprint: '2x1', root }] })
  assert.deepEqual(validateManifest(manifest), [])
  const wrong = edit(manifest, m => { m.layouts[0].root.value = { ref: '$sun.noon' } })
  assert.deepEqual(codes(wrong), ['FIELD_MISSING /layouts/0/root/value'])
})

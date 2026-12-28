import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonicalJson, isComplication, isWidget, parseManifest, previewComplication, resolveComplication, validateManifest, worstCaseComplication, standardRegistry,
} from '@haku/contracts/widgets'
import sunset from '../../../examples/widgets/sunset.ts'
import date from '../../../examples/widgets/date.ts'
import { choiceSetting, clock, concat, defineComplication, fmt, iconSetting, iconWhen, input, pick, setting, sun as sunRefs, textSetting, weatherCondition } from 'haku-sdk/widgets'
import readout from '../../../examples/widgets/readout.ts'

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
  formatVersion: 1, kind: 'complication', key: 'demo.indoor', release: '1.0.0', title: 'Indoor', shape: 'inline',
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
  // A text of any length is cut to the room it has, but fixed words must fit.
  assert.deepEqual(codes(edit(sensor, m => { m.content.text = [{ ref: 'sensor.unit' }] })), [])
  assert.deepEqual(codes(edit(sensor, m => { m.content.text = ['The unit of this sensor is ', { ref: 'sensor.unit' }] })), ['COMPLICATION_TEXT_LENGTH /content/text'])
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
  assert.deepEqual(resolveComplication(sunset, { reports: {}, sun }, now, sg),
    { shape: 'inline', icon: 'wb_twilight', text: '19:00', label: 'Sunset', spoken: 'Sunset at 19:00', short: 'Sunset', unavailable: false })
  assert.equal(resolveComplication(sunset, { reports: {}, sun }, now, { ...sg, hourCycle: 'h12' }).text, '7:00 pm')
  // Polar night: no sunset to show, so the face shows "Sunset" faded rather than a blank slot.
  const polar = resolveComplication(sunset, { reports: {} }, now, sg)
  assert.equal(polar.unavailable, true)
  assert.equal(polar.short, 'Sunset')

  assert.deepEqual(resolveComplication(date, { reports: {} }, now, sg),
    { shape: 'text', text: 'Sat 12', label: 'Dec', spoken: 'Sat 12 Dec', short: '12', unavailable: false })
  assert.equal(resolveComplication(sensor, { reports: { sensor: { value: 22.84 } } }, now, sg).text, '22.8°')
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

const resolved = (manifest, reports, more = {}) => resolveComplication(manifest, { reports, ...more }, now, sg)

const events = input('calendar', 'calendar.events.v1', { multiple: { combine: { events: { by: ['start'] } } } })
const next = pick('next', events.all('events'), item => [{ field: item.start, after: clock.now }, { field: item.allDay, equals: false }])
const nextEvent = defineComplication({
  key: 'demo.next-event', release: '1.0.0', title: 'Next event', shape: 'inline', inputs: [events], picks: [next],
  content: {
    icon: 'event',
    text: fmt.when([{ field: next.count, above: 0 }], concat(next.item.title, ' ', fmt.until(next.item.start, { style: 'largest', zero: 'now' })), 'No events'),
    label: 'Next', spoken: concat('Next event: ', fmt.when([{ field: next.count, above: 0 }], next.item.title, 'none')), short: 'Events',
  },
})
const event = (title, start, allDay = false) => ({ title, start, end: start, allDay, entry: { key: 'a', name: 'Home', color: 'blue', index: 0, availability: 'ready' } })
const calendar = (...list) => ({ calendar: { entries: [], all: { events: list }, picked: 1, missing: 0 } })

test('a pick finds the next event across calendars, and long text gives way to the time', () => {
  assert.deepEqual(codes(nextEvent), [])
  const past = event('Breakfast', '2026-12-12T01:00:00Z'), holiday = event('Holiday', '2026-12-13', true)
  assert.equal(resolved(nextEvent, calendar(past, holiday, event('Dentist', '2026-12-12T02:14:00Z'))).text, 'Dentist 4 mins')
  assert.equal(resolved(nextEvent, calendar(event('Dentist', '2026-12-12T02:10:00Z'))).text, 'Dentist now')
  const long = resolved(nextEvent, calendar(event('Quarterly planning with everyone', '2026-12-12T04:15:00Z')))
  assert.equal(long.text, 'Quarterly plannin… 2 hrs')
  assert.ok([...long.text].length <= 24)
  // An empty calendar is a reading of its own; one that doesn't answer is unavailable.
  assert.deepEqual([resolved(nextEvent, calendar(past)).text, resolved(nextEvent, calendar(past)).unavailable], ['No events', false])
  assert.equal(resolved(nextEvent, {}).unavailable, true)
  assert.equal(resolved(nextEvent, {}).short, 'Events')
})

test('the icon, the name and the decimals can come from the resource', () => {
  const reading = input('sensor', 'sensor.number.v1')
  const settings = { name: textSetting('Name', 'Sensor'), icon: iconSetting('Icon', 'sensors') }
  const manifest = defineComplication({
    key: 'demo.sensor', release: '1.0.0', title: 'Sensor', shape: 'inline', inputs: [reading], settings,
    content: {
      icon: setting(settings, 'icon'), label: setting(settings, 'name'), short: setting(settings, 'name'),
      text: concat(fmt.number(reading.field('value'), reading.field('digits')), fmt.when([{ field: reading.field('unit'), present: true }], concat(' ', reading.field('unit')))),
      spoken: concat(setting(settings, 'name'), ' ', fmt.number(reading.field('value'))),
    },
  })
  assert.deepEqual(codes(manifest), [])
  const given = { settings: { name: 'Living room humidity', icon: 'water_drop' } }
  assert.deepEqual(resolved(manifest, { sensor: { value: 48.27, unit: '%', digits: 1 } }, given),
    { shape: 'inline', icon: 'water_drop', text: '48.3 %', label: 'Living room humidity', spoken: 'Living room humidity 48', short: 'Living ro…', unavailable: false })
  assert.equal(resolved(manifest, { sensor: { value: 48.27, digits: 6 } }).text, '48.27')
  assert.equal(resolved(manifest, { sensor: { value: -0.04 } }).text, '0')
  // An icon that isn't one draws nothing, and a cleared name leaves the complication's own.
  const odd = resolved(manifest, { sensor: { value: 1 } }, { settings: { name: '', icon: 'no such icon' } })
  assert.equal(odd.icon, undefined)
  assert.equal(odd.label, undefined)
  assert.equal(odd.short, 'Sensor')
})

test('icons follow the weather and conditions', () => {
  const weather = input('weather', 'weather.forecast.v1')
  const base = { key: 'demo.icon', release: '1.0.0', title: 'Icon', shape: 'inline', inputs: [weather] }
  const content = { text: fmt.number(weather.field('temperature')), spoken: 'Weather', short: 'Weather' }
  const sky = defineComplication({ ...base, content: { ...content, icon: weatherCondition(weather.field('condition')) } })
  const heat = defineComplication({ ...base, content: { ...content, icon: iconWhen([{ field: weather.field('temperature'), above: 30 }], 'local_fire_department', iconWhen([{ field: weather.field('temperature'), below: 5 }], 'ac_unit', 'thermostat')) } })
  assert.deepEqual([codes(sky), codes(heat)], [[], []])
  assert.equal(resolved(sky, { weather: { condition: 'rainy', temperature: 20 } }).icon, 'rainy')
  assert.deepEqual([33, 1, 20].map(temperature => resolved(heat, { weather: { temperature } }).icon), ['local_fire_department', 'ac_unit', 'thermostat'])
  assert.deepEqual(codes(edit(heat, m => { m.content.icon.when[0].field.ref = 'weather.condition' })), ['FIELD_TYPE /content/icon/when/0/field'])
})

test('a world clock formats now in the zone the Owner chose', () => {
  const settings = { city: choiceSetting('City', 'Asia/Tokyo', [{ value: 'Asia/Tokyo', label: 'Tokyo' }, { value: 'America/New_York', label: 'New York' }]) }
  const manifest = defineComplication({
    key: 'demo.world', release: '1.0.0', title: 'World clock', shape: 'text', settings,
    content: { text: fmt.time(clock.now, { zone: setting(settings, 'city') }), label: fmt.option(setting(settings, 'city')), spoken: 'Time', short: fmt.option(setting(settings, 'city')) },
  })
  assert.deepEqual(codes(manifest), [])
  assert.deepEqual([resolved(manifest, {}).text, resolved(manifest, {}).label], ['11:09', 'Tokyo'])
  const york = resolved(manifest, {}, { settings: { city: 'America/New_York' } })
  assert.deepEqual([york.text, york.label], ['21:09', 'New York'])
  assert.deepEqual(codes(edit(manifest, m => { m.content.text[0].zone = 'Mars/Olympus' })), ['TIME_ZONE /content/text/0/zone'])
  assert.equal(resolved(manifest, {}, { settings: { city: 'Mars/Olympus' } }).unavailable, true)
})

test('daylight left counts down, and the clock gives the week and the day of the year', () => {
  const daylight = defineComplication({
    key: 'demo.daylight', release: '1.0.0', title: 'Daylight', shape: 'text',
    content: { text: fmt.when([{ field: sunRefs.setting, after: clock.now }], fmt.until(sunRefs.setting), 'Dark'), spoken: 'Daylight', short: concat('W', clock.weekNumber) },
  })
  assert.deepEqual(codes(daylight), [])
  const at = setting => resolved(daylight, {}, { sun: { nextRising: null, nextSetting: null, rising: null, setting } })
  assert.equal(at('2026-12-12T11:00:45Z').text, '8 hrs 51 mins')
  assert.equal(at('2026-12-12T01:00:45Z').text, 'Dark')
  assert.equal(at('2026-12-12T01:00:45Z').short, 'W50')
  assert.equal(resolved(edit(daylight, m => { m.content.short = [{ ref: '$clock.dayOfYear' }] }), {}).short, '346')
})

test('whole days keep their date in every zone, and start at midnight at home', () => {
  const manifest = edit(nextEvent, m => {
    delete m.picks.next.where
    m.content.text = [{ format: 'weekday', value: { ref: '$pick.next.item.start' } }, ' ', { format: 'until', value: { ref: '$pick.next.item.start' } }]
  })
  assert.deepEqual(codes(manifest), [])
  const at = zone => resolveComplication(manifest, { reports: calendar(event('Holiday', '2026-12-13', true)) }, now, { ...sg, timeZone: zone }).text
  assert.equal(at('Asia/Singapore'), 'Sun 13 hrs 50 mins')
  assert.equal(at('America/New_York'), 'Sun 1 day')
})

test('mistakes in picks, conditions and icons are named', () => {
  assert.ok(codes(edit(nextEvent, m => { m.picks.next.from.ref = 'calendar.picked' })).includes('FIELD_TYPE /picks/next/from'))
  assert.deepEqual(codes(edit(nextEvent, m => { m.picks.next.where[0].field.ref = '$item.nope' })), ['FIELD_MISSING /picks/next/where/0/field'])
  assert.deepEqual(codes(edit(nextEvent, m => { m.content.label = [{ ref: '$item.title' }] })), ['SCOPE_INVALID /content/label/0'])
  assert.deepEqual(codes(edit(nextEvent, m => { m.content.short = [{ ref: '$pick.next.item.title' }] })), ['COMPLICATION_SHORT_SCOPE /content/short/0'])
  assert.deepEqual(codes(edit(nextEvent, m => { m.content.label = [{ format: 'option', value: { ref: '$pick.next.count' } }] })), ['FIELD_TYPE /content/label/0/value'])
  assert.ok(codes(edit(nextEvent, m => { m.inputs.calendar.multiple.combine.events.by = ['nope'] })).includes('FIELD_TYPE /inputs/calendar/multiple/combine/events'))
})

test('a preview draws the sample at its own moment, or data made up for the inputs', () => {
  const sample = { at: '2026-12-12T10:00:00', zone: 'Asia/Singapore', reports: { calendar: { entries: [{ events: [{ title: 'Dentist', start: '2026-12-12T03:00:00Z', end: '2026-12-12T04:00:00Z', allDay: false }], entry: event('', '').entry }] } } }
  const manifest = { ...nextEvent, preview: sample }
  assert.deepEqual(codes(manifest), [])
  assert.equal(previewComplication(manifest, standardRegistry, sg).text, 'Dentist 1 hr')
  assert.deepEqual(codes({ ...nextEvent, preview: { ...sample, reports: { other: {} } } }), ['PREVIEW_UNKNOWN_INPUT /preview/reports/other'])
  assert.equal(previewComplication(sunset, standardRegistry, sg).text, '19:01')
  assert.equal(previewComplication(sensor, standardRegistry, sg).unavailable, false)
})

test('worst case text takes the wider branch and fills what may be cut', () => {
  const worst = worstCaseComplication(nextEvent, standardRegistry)
  assert.equal([...worst.text].length <= 24, true)
  assert.match(worst.text, /… 358 days$/)
  assert.equal(worst.icon, 'event')
})

// HAK-793: Haku's own complications, as their samples read on a 12-hour clock.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { previewComplication, standardRegistry, validateManifest, worstCaseComplication } from '@haku/contracts/widgets'

const folder = new URL('../../../examples/widgets/complications/', import.meta.url)
const all = new Map()
for (const file of await readdir(folder)) {
  if (file === 'samples.ts') continue
  const manifest = JSON.parse(JSON.stringify((await import(new URL(file, folder).href)).default))
  all.set(manifest.key.slice('haku.'.length), manifest)
}
const h12 = { locale: 'en-GB', hourCycle: 'h12' }
const read = key => { const { label, text } = previewComplication(all.get(key), standardRegistry, h12); return [label, text] }

test('each one is valid, has a sample to show and fits its place at its longest', () => {
  assert.equal(all.size, 24)
  for (const [key, manifest] of all) {
    assert.deepEqual(validateManifest(manifest), [], key)
    const sample = previewComplication(manifest, standardRegistry, h12)
    assert.equal(sample.unavailable, false, key)
    assert.ok(sample.icon && sample.text && sample.spoken, key)
    assert.ok(worstCaseComplication(manifest, standardRegistry).text.length <= 24, key)
  }
})

test('their samples read as they should', () => {
  assert.deepEqual(Object.fromEntries([...all.keys()].map(key => [key, read(key)])), {
    'chance-of-rain': ['Rain today', '80%'], 'climate-reading': ['Bedroom', '26.5° to 24.0°'], 'cover-reading': ['Blinds', '40% open'],
    'daylight-left': ['Daylight left', '8 hrs 51 mins'], 'events-left': ['Events today', '2'], 'feels-like': ['Feels like', '33°'],
    'status-reading': ['Haku', 'All good'], 'updates-reading': ['Updates', '2'], 'high-low': ['Today', '31° / 25°'], humidity: ['Humidity', '78%'],
    'next-event': ['3:00 pm', 'Dentist'], 'next-rain': ['Rain', '3:00 pm'], 'next-to-do': ['Today', 'Water the plants'],
    'now-playing-reading': ['Analog Coast', 'Night Drive'], 'power-reading': ['Lights', '3 on'], 'sensor-reading': ['Living room', '22.4°C'],
    'state-reading': ['Front door', 'Closed'], sunrise: ['Sunrise', '6:58 am'], 'to-dos-left': ['To-dos', '3'], today: ['Saturday', '12 Dec'],
    'uv-index': ['UV', '7 High'], 'week-number': ['Week', '50'], wind: ['Wind', '12 km/h NE'], 'world-clock': ['London', '10:09 am'],
  })
})

/** The complication with its sample's report changed. */
const having = (key, input, change) => {
  const manifest = structuredClone(all.get(key))
  const report = manifest.preview.reports[input]
  for (const one of report.entries ?? [report]) Object.assign(one, change)
  return previewComplication(manifest, standardRegistry, h12)
}

test('one of something is spoken as one, and nothing left says so', () => {
  assert.equal(having('to-dos-left', 'lists', { open: 1 }).spoken, '1 to-do left')
  assert.equal(having('updates-reading', 'updates', { count: 1 }).spoken, '1 update waiting')
  assert.equal(having('updates-reading', 'updates', { count: 0 }).text, 'None')
  const free = having('next-event', 'calendar', { events: [] })
  assert.equal(free.unavailable, false)
  assert.equal(free.text, 'No events')
  assert.equal(having('events-left', 'calendar', { events: [] }).text, '0')
})

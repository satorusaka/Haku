// Widget previews (doc 30, HAK-278): the author's sample data, its checks and the generated fallback.
import assert from 'node:assert/strict'
import test from 'node:test'
import { previewData, previewDefaults, previewHints, previewInstant, standardRegistry, validateManifest } from '@haku/contracts/v3'
import readout from '../../../examples/widget-v3/readout.ts'
import calendar from '../../../examples/widget-v3/calendar.ts'
import glance from '../../../examples/widget-v3/glance.ts'

const { preview: _, ...bare } = readout
const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)

test('a preview pins its moment in its zone, by default 10:09:30 on 12 Dec 2026 in UTC', () => {
  assert.equal(new Date(previewInstant()).toISOString(), '2026-12-12T10:09:30.000Z')
  assert.equal(new Date(previewInstant('2026-12-12T10:09:30', 'Asia/Singapore')).toISOString(), '2026-12-12T02:09:30.000Z')
  assert.equal(new Date(previewInstant('2026-07-01T12:00:00', 'Europe/London')).toISOString(), '2026-07-01T11:00:00.000Z')
  assert.deepEqual(previewDefaults, { at: '2026-12-12T10:09:30', zone: 'UTC' })
  const data = previewData(readout, '2x1', standardRegistry)
  assert.equal(data.timeZone, 'Asia/Singapore')
  assert.equal(new Date(data.now).toISOString(), '2026-12-12T02:09:30.000Z')
})

test('the example widgets carry valid previews and draw no generated data', () => {
  for (const widget of [readout, calendar, glance]) {
    assert.deepEqual(validateManifest(widget), [], widget.key)
    assert.deepEqual(previewHints(widget), [], widget.key)
    for (const { footprint } of widget.layouts) assert.deepEqual(previewData(widget, footprint, standardRegistry).generated, [])
  }
  assert.deepEqual(previewData(readout, '2x2', standardRegistry).settings, { label: 'Living room' })
  assert.equal(previewData(readout, '2x2', standardRegistry).reports.sensor.value, 22.8)
})

test('a footprint sample replaces the reports and settings it names', () => {
  const manifest = { ...readout, preview: { ...readout.preview, footprints: { '1x1': { reports: { sensor: { value: -18.3, unit: '°C' } } } } } }
  assert.deepEqual(validateManifest(manifest), [])
  assert.equal(previewData(manifest, '1x1', standardRegistry).reports.sensor.value, -18.3)
  assert.equal(previewData(manifest, '1x1', standardRegistry).settings.label, 'Living room')
  assert.equal(previewData(manifest, '2x1', standardRegistry).reports.sensor.value, 22.8)
})

test('samples are checked like real reports, and only name what the widget declares', () => {
  assert.deepEqual(codes({ ...bare, preview: { reports: { sensor: { value: 'warm' } } } }), ['REPORT_INVALID /preview/reports/sensor/value'])
  assert.deepEqual(codes({ ...bare, preview: { reports: { other: { value: 1 } } } }), ['PREVIEW_UNKNOWN_INPUT /preview/reports/other'])
  assert.deepEqual(codes({ ...bare, preview: { settings: { digits: 7, colour: 'red' } } }),
    ['PREVIEW_SETTING /preview/settings/colour', 'PREVIEW_SETTING /preview/settings/digits'])
  assert.deepEqual(codes({ ...bare, preview: { footprints: { '8x8': {} } } }), ['PREVIEW_FOOTPRINT /preview/footprints/8x8'])
  assert.deepEqual(codes({ ...bare, preview: { at: '10:09', zone: 'Mars/Olympus' } }), ['PREVIEW_CLOCK /preview/at', 'PREVIEW_CLOCK /preview/zone'])
  assert.deepEqual(codes({ ...bare, preview: { extra: true } }), ['UNKNOWN_FIELD /preview/extra'])
  // History and calendar samples get their own contract checks, with the same codes as a provider's report.
  const history = structuredClone(glance.preview.reports.room)
  history.window = { start: history.window.end, end: history.window.start }
  assert.deepEqual(codes({ ...glance, preview: { reports: { room: history } } }), ['HISTORY_SPAN /preview/reports/room/window'])
  const range = structuredClone(calendar.preview.reports.schedule)
  range.zone = 'Nowhere/Here'
  assert.deepEqual(codes({ ...calendar, preview: { reports: { schedule: range } } }), ['CALENDAR_ZONE /preview/reports/schedule/zone'])
})

test('a missing preview only warns, and the host generates a valid sample from the report schema', () => {
  assert.deepEqual(validateManifest(bare), [])
  const [hint, ...rest] = previewHints(bare)
  assert.equal(rest.length, 0)
  assert.equal(hint.code, 'PREVIEW_MISSING')
  assert.equal(hint.severity, 'warning')
  assert.equal(hint.actual, 'missing at 1x1, 2x1..4x1, 2x2, 3x2..6x4')
  for (const widget of [bare, { ...glance, preview: undefined }, { ...calendar, preview: undefined }]) {
    const { preview: __, ...plain } = widget
    const data = previewData(plain, plain.layouts[0].footprint, standardRegistry)
    assert.deepEqual(data.generated, Object.keys(plain.inputs))
    // The generated sample passes the same checks an author's would.
    assert.deepEqual(validateManifest({ ...plain, preview: { reports: data.reports } }), [], plain.key)
  }
})

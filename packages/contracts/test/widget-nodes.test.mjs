import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v1WidgetPackageSchema } from '@haku/contracts'

const clock = {
  formatVersion: 1, key: 'example.clock', release: '1.0.0', title: 'Clock', footprints: [{ cols: 2, rows: 2 }], inputs: {},
  settingDefaults: { label: 'Clock', hourCycle: 'h23' },
  root: { type: 'stack', children: [{ type: 'time', hourCycle: 'hourCycle' }, { type: 'date', style: 'long' }] },
}

test('time and date nodes read the display clock and need no inputs (ADR-023)', () => {
  assert.ok(v1WidgetPackageSchema.safeParse(clock).success)
  assert.ok(v1WidgetPackageSchema.safeParse({ ...clock, settingDefaults: { label: 'Clock' }, root: { type: 'time' } }).success)
  const undeclared = v1WidgetPackageSchema.safeParse({ ...clock, settingDefaults: { label: 'Clock' } })
  assert.deepEqual(undeclared.error?.issues.map(issue => issue.path.join('.')), ['root.children.0.hourCycle'])
  const invalidCycle = v1WidgetPackageSchema.safeParse({ ...clock, settingDefaults: { label: 'Clock', hourCycle: '24h' } })
  assert.equal(invalidCycle.success, false)
  assert.equal(v1WidgetPackageSchema.safeParse({ ...clock, root: { type: 'date', style: 'medium' } }).success, false)
})

test('text nodes accept title and body variants', () => {
  const text = { ...clock, settingDefaults: { title: 'Note', body: 'Hello' },
    root: { type: 'stack', children: [{ type: 'text', setting: 'title', variant: 'title' }, { type: 'text', setting: 'body', variant: 'body' }] } }
  assert.ok(v1WidgetPackageSchema.safeParse(text).success)
  assert.equal(v1WidgetPackageSchema.safeParse({ ...text, root: { type: 'text', setting: 'title', variant: 'caption' } }).success, false)
})

test('a light reports an optional 0-100 level that widgets may read (ADR-024)', async () => {
  const { v1RuntimeSnapshotSchema } = await import('@haku/contracts')
  const light = {
    formatVersion: 1, key: 'example.dimmer', release: '1.0.0', title: 'Dimmer', footprints: [{ cols: 2, rows: 2 }],
    inputs: { light: 'light.power.v1' }, settingDefaults: {}, root: { type: 'value', input: 'light', field: 'level' },
  }
  assert.ok(v1WidgetPackageSchema.safeParse(light).success)
  const input = level => v1RuntimeSnapshotSchema.shape.widgets.element.shape.inputs.safeParse({
    light: { availability: 'ready', value: { isOn: true, level }, receivedAt: '2026-11-28T00:00:00Z' },
  }).success
  assert.ok(input(64))
  assert.equal(input(101), false)
  assert.equal(input(6.5), false)
})

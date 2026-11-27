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

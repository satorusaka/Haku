import assert from 'node:assert/strict'
import { test } from 'node:test'

test('a light reports an optional 0-100 level that widgets may read (ADR-024)', async () => {
  const { v1RuntimeSnapshotSchema, v2WidgetPackageSchema } = await import('@haku/contracts')
  const light = {
    formatVersion: 2, key: 'example.dimmer', release: '1.0.0', title: 'Dimmer', inputs: { light: { capability: 'light.power.v1' } },
    settingDefaults: {}, layouts: [{ footprint: '2x2', root: { type: 'value', value: { bind: 'light.level' } } }],
  }
  assert.ok(v2WidgetPackageSchema.safeParse(light).success)
  const input = level => v1RuntimeSnapshotSchema.shape.widgets.element.shape.inputs.safeParse({
    light: { availability: 'ready', value: { isOn: true, level }, receivedAt: '2026-11-28T00:00:00Z' },
  }).success
  assert.ok(input(64))
  assert.equal(input(101), false)
  assert.equal(input(6.5), false)
})

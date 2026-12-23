// Catalog previews (doc 30, HAK-279): a widget's sample data becomes ready resources the renderer draws as granted.
import test from 'node:test'
import assert from 'node:assert/strict'
import { previewData, standardRegistry } from '@haku/contracts/widgets'
import { previewResources } from '../src/widgets/preview-resources.ts'
import lamp from '../../../examples/widgets/lamp.ts'
import readout from '../../../examples/widgets/readout.ts'

test('preview resources are ready, complete and carry every action of their capability', () => {
  const data = previewData(lamp, '2x2', standardRegistry)
  const { light } = previewResources(lamp, data, standardRegistry)
  assert.equal(light.availability, 'ready')
  assert.equal(light.complete, true)
  assert.equal(light.capability, 'light.control.v1')
  assert.deepEqual(light.actions, Object.keys(standardRegistry['light.control.v1'].actions))
  assert.equal(light.report.level, 64)
  assert.equal(light.asOf, '2026-12-12T02:09:30.000Z')
})

test('a widget without a preview still draws, from a generated sample', () => {
  const { preview: _, ...plain } = readout
  const data = previewData(plain, '2x1', standardRegistry)
  assert.deepEqual(data.generated, ['sensor'])
  assert.equal(typeof previewResources(plain, data, standardRegistry).sensor.report.value, 'number')
})

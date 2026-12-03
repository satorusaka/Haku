import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { referenceProfile, v1RuntimeSnapshotSchema, v2ControlArgument, v2StandardCapabilities } from '@haku/contracts'
import { snapshotCapabilities, v1DisplayView } from '../src/v1View.ts'

test('the Display Runtime allows the actions the server grants on inputs with a fresh report, for any widget package', () => {
  const light = randomUUID()
  const resource = randomUUID()
  const custom = randomUUID()
  const createdAt = new Date().toISOString()
  const manifest = { formatVersion: 2, title: 'Fixture light', release: '1.0.0',
    inputs: { light: { capability: 'light.power.v1' } }, settings: { label: { kind: 'text', label: 'Name', default: 'Bathroom' } },
    layouts: [{ footprint: '2x2', root: { type: 'toggle', input: 'light', action: 'setPower', value: { bind: 'light.isOn' } } }] }
  const definitions = ['haku.light', 'vendor.light'].map((key, index) => ({
    id: randomUUID(), definitionId: [light, custom][index], createdAt, digest: 'a'.repeat(64), package: { ...manifest, key },
  }))
  const instances = [light, custom].map(definitionId => ({
    id: randomUUID(), definitionId, bindings: { light: resource }, settings: {},
  }))
  const snapshot = v1RuntimeSnapshotSchema.parse({
    revisionId: randomUUID(), projectionVersion: 1, navigation: null, definitions,
    configuration: {
      formatVersion: 1, defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: 'home', pageOrder: ['home'],
      pages: [{ id: 'home', name: 'Home', background: null, widgets: instances,
        layouts: { landscape: { type: 'grid', placements: instances.map(({ id }, index) => ({ instanceId: id, col: index * 2, row: 0, cols: 2, rows: 2 })) } } }],
    },
    widgets: instances.map(({ id }) => ({
      instanceId: id, inputs: { light: { availability: 'ready', value: { isOn: true }, receivedAt: createdAt } },
      availableActions: [{ inputKey: 'light', action: 'setPower' }],
    })),
  })
  const displayId = randomUUID()
  const view = v1DisplayView(displayId, snapshot)
  assert.equal(view.displayId, displayId)
  assert.equal(view.revisionId, snapshot.revisionId)
  assert.equal(view.homePageId, 'home')
  assert.deepEqual(view.pageIds, ['home'])
  assert.deepEqual([...view.allowedActions.keys()], instances.map(({ id }) => id))
  assert.deepEqual([...view.allowedActions.get(instances[1].id)], ['light/setPower'])
  snapshot.widgets[0].inputs.light.availability = 'stale'
  snapshot.widgets[1].availableActions = []
  assert.equal(v1DisplayView(displayId, snapshot).allowedActions.size, 0)
})

test('the Display Runtime renders extension capabilities from the snapshot alongside the standard ones', () => {
  assert.equal(snapshotCapabilities(null), v2StandardCapabilities)
  const range = {
    name: 'example.contrib.graph.v1', report: { type: 'object', properties: { total: { type: 'integer', minimum: 0 } } },
    actions: { setRange: { args: { type: 'object', required: ['weeks'], properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 } } } } },
  }
  const registry = snapshotCapabilities({ capabilities: [range, { ...range, name: 'light.power.v1' }] })
  assert.equal(registry['light.power.v1'], v2StandardCapabilities['light.power.v1'], 'a standard name keeps its standard contract')
  assert.ok(v2ControlArgument(registry['example.contrib.graph.v1'], 'setRange'), 'a stepper can build its argument')
})

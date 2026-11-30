import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { referenceProfile, v1RuntimeSnapshotSchema } from '@haku/contracts'
import { v1DisplayView } from '../src/v1View.ts'

test('the reference Display Runtime presents the v1 Light and treats other widget packages as read-only', () => {
  const light = randomUUID()
  const resource = randomUUID()
  const custom = randomUUID()
  const createdAt = new Date().toISOString()
  const manifest = { formatVersion: 2, title: 'Fixture light', release: '1.0.0',
    inputs: { light: { capability: 'light.power.v1' } }, settingDefaults: { label: 'Bathroom' },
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
  assert.equal(view.config.displayId, displayId)
  assert.equal(view.config.config.homePageId, 'home')
  assert.equal(view.config.config.pages[0].widgets[0].settings.label, 'Bathroom')
  assert.deepEqual(view.config.definitions[1].root, { type: 'text', setting: 'label' })
  assert.equal(view.config.config.pages[0].widgets[1].bindings.light, null)
  assert.deepEqual(view.widgets, [{
    instanceId: instances[0].id, powerAllowed: true, light: { availability: 'ready', report: { isOn: true, receivedAt: createdAt } },
  }])
  snapshot.widgets[0].inputs.light.availability = 'stale'
  assert.equal(v1DisplayView(displayId, snapshot).widgets[0].powerAllowed, false)
})

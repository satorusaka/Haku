import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hoistGroupMembers, v1GroupMemberCapabilities, withGroupMembers } from '@haku/contracts'

const group = '11111111-1111-4111-8111-111111111111'
const lamp = '22222222-2222-4222-8222-222222222222'
const members = { total: 2, on: 1, items: [{ key: 'light.a', label: 'A', isOn: true }, { key: 'light.b', label: 'B', isOn: false }] }
const definitions = [
  { definitionId: 'switch', package: { inputs: { power: { capability: 'control.power.v1' } } } },
  { definitionId: 'fan', package: { inputs: { fan: { capability: 'fan.control.v1' } } } },
]
const configuration = {
  pages: [{
    widgets: [
      { id: 'w1', definitionId: 'switch', bindings: { power: group } },
      { id: 'w2', definitionId: 'fan', bindings: { fan: group } },
      { id: 'w3', definitionId: 'switch', bindings: { power: lamp } },
    ],
  }],
}
const ready = value => ({ availability: 'ready', receivedAt: '2026-12-10T00:00:00.000Z', value })
const widgets = [
  { instanceId: 'w1', inputs: { power: ready({ isOn: true, members }) }, availableActions: [] },
  { instanceId: 'w2', inputs: { fan: ready({ isOn: true, speed: 50, members }) }, availableActions: [] },
  { instanceId: 'w3', inputs: { power: ready({ isOn: false }) }, availableActions: [] },
]

test('the group capabilities are the standard ones whose reports carry members', () => {
  assert.deepEqual([...v1GroupMemberCapabilities].sort(), ['control.level.v1', 'control.power.v1', 'fan.control.v1', 'light.control.v1'])
})

test('a group\'s members travel once and come back into every input bound to it', () => {
  const shared = hoistGroupMembers(configuration, definitions, widgets)
  assert.deepEqual(shared.members, { [group]: members })
  assert.deepEqual(shared.widgets[0].inputs.power.value, { isOn: true })
  assert.deepEqual(shared.widgets[1].inputs.fan.value, { isOn: true, speed: 50 })
  assert.deepEqual(shared.widgets[2], widgets[2])
  const restored = withGroupMembers({ configuration, definitions, widgets: shared.widgets, members: shared.members })
  assert.deepEqual(restored.widgets, widgets)
  assert.equal(Object.hasOwn(restored, 'members'), false)
})

test('members that differ between reports of one resource stay inline', () => {
  const other = { ...members, on: 2 }
  const differing = [widgets[0], { ...widgets[1], inputs: { fan: ready({ isOn: true, speed: 50, members: other }) } }]
  const shared = hoistGroupMembers(configuration, definitions, differing)
  assert.deepEqual(shared.members, { [group]: members })
  assert.deepEqual(shared.widgets[1].inputs.fan.value.members, other)
  assert.deepEqual(withGroupMembers({ configuration, definitions, ...shared }).widgets, differing)
})

test('a snapshot without shared members is left as it is', () => {
  const snapshot = { configuration, definitions, widgets }
  assert.equal(withGroupMembers(snapshot), snapshot)
})

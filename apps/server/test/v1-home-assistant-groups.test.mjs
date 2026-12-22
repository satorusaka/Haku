import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities, v2ValueValidator } from '@haku/contracts'
import { confirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { controlCapabilities, controlIcon, controlService, groupMembers } from '../../../extensions/home-assistant/src/controls.ts'
import { extension, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const entity = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes })

test('light, switch, fan and old-style groups list their members (ADR-033 amendment, groups)', () => {
  assert.deepEqual(groupMembers(entity('light.downstairs', 'on', { entity_id: ['light.a', 'light.b', 'light.a', 'light.downstairs', 'Bad id', 3] })), ['light.a', 'light.b'])
  assert.equal(groupMembers(entity('light.desk', 'on', {})), undefined)
  assert.equal(groupMembers(entity('light.empty', 'on', { entity_id: [] })), undefined)
  assert.equal(groupMembers(entity('cover.all', 'open', { entity_id: ['cover.a'] })), undefined, 'cover groups wait for their own widget')
  assert.deepEqual(groupMembers(entity('switch.plugs', 'off', { entity_id: ['switch.a'] })), ['switch.a'])
  // Old-style groups switch with homeassistant.turn_on and turn_off, and only when they are on or off.
  const old = entity('group.kitchen', 'on', { entity_id: ['light.a', 'switch.b'] })
  assert.deepEqual(controlCapabilities(old), ['control.power.v1'])
  assert.deepEqual(controlCapabilities(entity('group.family', 'home', { entity_id: ['person.a'] })), [])
  assert.deepEqual(controlCapabilities(entity('group.nothing', 'on')), [])
  assert.deepEqual(controlService('control.power.v1', 'setPower', { isOn: false }, old), { domain: 'homeassistant', service: 'turn_off' })
  assert.equal(controlIcon(old), 'home')

  const members = { total: 4, on: 2, items: [{ key: 'a', label: 'Lamp', isOn: true }, { key: 'b', label: 'Spot', isOn: false }] }
  for (const capability of ['control.power.v1', 'control.level.v1', 'light.control.v1']) {
    assert.ok(v2ReportValidator(v2StandardCapabilities[capability]).safeParse(
      capability === 'light.control.v1'
        ? { isOn: true, level: 50, warmth: null, effect: null, effects: [], supports: { level: true, warmth: false, effect: false }, members }
        : capability === 'control.power.v1' ? { isOn: true, members } : { isOn: true, level: 50, members }).success, capability)
    assert.ok(v2ValueValidator(v2StandardCapabilities[capability].actions.setMemberPower.args).safeParse({ member: 'a', isOn: false }).success)
    const confirm = confirmationFor(capability, 'setMemberPower')
    assert.equal(confirm({ member: 'b', isOn: false }, { members }), true)
    assert.equal(confirm({ member: 'b', isOn: true }, { members }), false)
    assert.equal(confirm({ member: 'z', isOn: true }, { members }), false, 'an unlisted member never confirms')
  }
})

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter event was not received.')
}

test('a Home Assistant group reports its members, follows them, and switches one member at a time', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const ids = Object.fromEntries(['group', 'lamp', 'spot', 'hidden', 'plug', 'old'].map(name => [name, randomUUID().replaceAll('-', '')]))
  const at = (minute = 0) => `2026-12-07T08:0${minute}:00.000000+00:00`
  const light = (entity_id, state, name, minute = 0, extra = {}) => ({
    entity_id, state, last_updated: at(minute), attributes: { friendly_name: name, supported_color_modes: ['brightness'], brightness: state === 'on' ? 255 : null, ...extra },
  })
  fixture.states = [...fixture.states,
    light('light.downstairs', 'on', 'Downstairs', 0, { entity_id: ['light.lamp', 'light.spot', 'light.hidden', 'light.missing'] }),
    light('light.lamp', 'on', 'Lamp'), light('light.spot', 'off', 'Spot'), light('light.hidden', 'on', 'Hidden'),
    { entity_id: 'switch.plug', state: 'off', last_updated: at(), attributes: { friendly_name: 'Plug' } },
    { entity_id: 'group.kitchen', state: 'on', last_updated: at(), attributes: { friendly_name: 'Kitchen', entity_id: ['light.lamp', 'switch.plug'] } },
  ]
  fixture.registry = [...fixture.registry,
    { id: ids.group, entity_id: 'light.downstairs', disabled_by: null }, { id: ids.lamp, entity_id: 'light.lamp', disabled_by: null },
    { id: ids.spot, entity_id: 'light.spot', disabled_by: null }, { id: ids.hidden, entity_id: 'light.hidden', disabled_by: 'user' },
    { id: ids.plug, entity_id: 'switch.plug', disabled_by: null }, { id: ids.old, entity_id: 'group.kitchen', disabled_by: null },
  ]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const observed = (key, capability, from = 0) => updates.slice(from).filter(update => update.type === 'observations').flatMap(update => update.observations)
    .filter(item => item.key === key && item.capability === capability).at(-1)

  // A disabled member and one Home Assistant doesn't have count in the total but aren't listed.
  const lamp = { key: ids.lamp, label: 'Lamp', isOn: true }
  const spot = { key: ids.spot, label: 'Spot', isOn: false }
  assert.deepEqual(observed(ids.group, 'control.power.v1').value.members, { total: 4, on: 1, items: [lamp, spot] })
  assert.deepEqual(observed(ids.group, 'light.control.v1').value.members, { total: 4, on: 1, items: [lamp, spot] })
  assert.equal(observed(ids.group, 'light.power.v1').value.members, undefined, 'light.power.v1 has no members field')
  assert.equal(observed(ids.lamp, 'control.power.v1').value.members, undefined, 'only groups report members')
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  assert.deepEqual(catalog.find(resource => resource.key === ids.old).capabilities, ['control.power.v1'])
  assert.deepEqual(observed(ids.old, 'control.power.v1').value.members, { total: 2, on: 1, items: [lamp, { key: ids.plug, label: 'Plug', isOn: false }] })

  // A member's change reports its groups again, though the groups' own states didn't change.
  const mark = updates.length
  fixture.stateChange('light.spot', light('light.spot', 'on', 'Spot', 1), light('light.spot', 'off', 'Spot'))
  const regrouped = await waitFor(() => observed(ids.group, 'control.power.v1', mark))
  assert.deepEqual(regrouped.value.members, { total: 4, on: 2, items: [lamp, { ...spot, isOn: true }] })
  // The extension's reports carry the time they were made.
  if (!extension) assert.equal(regrouped.reportedAt.slice(0, 19), '2026-12-07T08:01:00', 'at the member\'s time, so it replaces the group\'s last report')
  assert.equal(observed(ids.old, 'control.power.v1', mark), undefined, 'a group the member isn\'t in stays quiet')

  // setMemberPower calls the member's own service, and only for a member of this group.
  const invocation = (key, args, capability = 'light.control.v1') => ({
    invocationId: randomUUID(), key, capability, action: 'setMemberPower', args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  assert.equal(await session.declines(invocation(ids.group, { member: ids.plug, isOn: true })), true, 'not a member of this group')
  assert.equal(await session.declines(invocation(ids.group, { member: ids.hidden, isOn: false })), true, 'a disabled member')
  assert.equal(await session.declines(invocation(ids.group, { member: ids.lamp, isOn: false, extra: 1 })), true)
  assert.equal(await session.declines(invocation(ids.group, { member: ids.lamp, isOn: false }, 'light.power.v1')), true, 'light.power.v1 has no members')
  const sent = invocation(ids.group, { member: ids.spot, isOn: false })
  assert.equal(session.invoke(sent), true)
  await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === sent.invocationId))
  const old = invocation(ids.old, { member: ids.plug, isOn: true }, 'control.power.v1')
  assert.equal(session.invoke(old), true)
  await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === old.invocationId))
  const whole = { ...invocation(ids.old, { isOn: false }, 'control.power.v1'), action: 'setPower' }
  assert.equal(session.invoke(whole), true)
  await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === whole.invocationId))
  assert.deepEqual(fixture.serviceCalls.map(call => [call.domain, call.service, call.target.entity_id]), [
    ['light', 'turn_off', 'light.spot'], ['switch', 'turn_on', 'switch.plug'], ['homeassistant', 'turn_off', 'group.kitchen'],
  ])
})

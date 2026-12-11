// Command feedback per action (HAK-143): two changes in the More drawer, such as fan then swing, each keep their own
// optimistic value and failure mark, and neither is dropped while the other is in flight.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asking, CommandLanes, settled } from '../src/command-feedback.ts'

const fan = { inputKey: 'climate', action: 'setFanMode', args: { fanMode: 'low' } }
const swing = { inputKey: 'climate', action: 'setSwing', args: { swing: 'vertical' } }
const power = { inputKey: 'climate', action: 'setPower', args: { isOn: false } }

test('two actions in flight keep both intents', () => {
  const both = asking(asking(undefined, fan), swing)
  assert.deepEqual(Object.keys(both.intents), ['climate/setFanMode', 'climate/setSwing'])
  assert.deepEqual(both.intents['climate/setSwing'], swing)
})

test('settling one action keeps the other', () => {
  const left = settled(asking(asking(undefined, fan), swing), 'climate/setFanMode', {})
  assert.deepEqual(Object.keys(left.intents), ['climate/setSwing'])
  assert.equal(left.message, undefined)
})

test('a failure is kept under its action and as the latest message', () => {
  const failed = settled(asking(asking(undefined, fan), swing), 'climate/setSwing', { message: 'Rejected', tone: 'danger' })
  assert.deepEqual(failed.failures, { 'climate/setSwing': { message: 'Rejected', tone: 'danger' } })
  assert.equal(failed.message, 'Rejected')
  assert.equal(failed.tone, 'danger')
  assert.deepEqual(Object.keys(failed.intents), ['climate/setFanMode'])
})

test('asking again clears that action\'s failure', () => {
  const failed = settled(asking(undefined, swing), 'climate/setSwing', { message: 'Failed', tone: 'danger' })
  const again = asking(failed, swing)
  assert.equal(again.failures, undefined)
  assert.equal(again.message, undefined)
})

test('nothing left returns undefined', () => {
  assert.equal(settled(asking(undefined, fan), 'climate/setFanMode', {}), undefined)
})

test('a toggle shows the state it asked for until its command settles', () => {
  const asked = asking(asking(undefined, power), fan)
  assert.equal(asked.requested, false)
  assert.equal(settled(asked, 'climate/setPower', {}).requested, undefined)
  assert.equal(settled(asked, 'climate/setFanMode', {}).requested, false)
})

test('a different action on the same widget is sent while another is in flight', () => { // Review Focus 3
  const lanes = new CommandLanes()
  assert.equal(lanes.start('w', 'climate/setFanMode', fan, 'a'), 'send')
  assert.equal(lanes.start('w', 'climate/setSwing', swing, 'b'), 'send')
  assert.equal(lanes.start('v', 'climate/setFanMode', fan, 'c'), 'send')
})

test('the same action with a value queues and the latest is sent next', () => {
  const lanes = new CommandLanes()
  lanes.start('w', 'climate/setFanMode', fan, 'a')
  assert.equal(lanes.start('w', 'climate/setFanMode', { ...fan, args: { fanMode: 'mid' } }, 'b'), 'queue')
  assert.equal(lanes.start('w', 'climate/setFanMode', { ...fan, args: { fanMode: 'high' } }, 'c'), 'queue')
  assert.equal(lanes.inFlight('w', 'climate/setFanMode')?.id, 'a')
  assert.deepEqual(lanes.finish('w', 'climate/setFanMode', 'a')?.args, { fanMode: 'high' })
  assert.equal(lanes.inFlight('w', 'climate/setFanMode'), undefined)
})

test('the same action without a value is dropped while in flight', () => {
  const lanes = new CommandLanes()
  const press = { inputKey: 'media', action: 'next', args: {} }
  lanes.start('w', 'media/next', press, 'a')
  assert.equal(lanes.start('w', 'media/next', press, 'b'), 'drop')
})

test('a finish for a command that is no longer in flight is ignored', () => {
  const lanes = new CommandLanes()
  lanes.start('w', 'climate/setFanMode', fan, 'a')
  assert.equal(lanes.finish('w', 'climate/setFanMode', 'zzz'), undefined)
  assert.equal(lanes.inFlight('w', 'climate/setFanMode')?.id, 'a')
})

test('busy tells whether any command of a widget is in flight', () => {
  const lanes = new CommandLanes()
  lanes.start('w', 'climate/setFanMode', fan, 'a')
  assert.equal(lanes.busy('w'), true)
  assert.equal(lanes.busy('v'), false)
  lanes.finish('w', 'climate/setFanMode', 'a')
  assert.equal(lanes.busy('w'), false)
})

test('the state line shows the latest outcome: a later ask or success clears an earlier failure, the row mark stays', () => {
  const mode = { inputKey: 'climate', action: 'setMode', args: { mode: 'dry' } }
  const fan = { inputKey: 'climate', action: 'setFanMode', args: { fanMode: 'low' } }
  const failed = settled(asking(undefined, mode), 'climate/setMode', { message: 'Rejected', tone: 'danger' })
  const asked = asking(failed, fan)
  assert.equal(asked.message, undefined)
  assert.equal(asked.tone, undefined)
  assert.deepEqual(asked.failures, { 'climate/setMode': { message: 'Rejected', tone: 'danger' } })
  const done = settled(asked, 'climate/setFanMode', {})
  assert.equal(done.message, undefined)
  assert.deepEqual(done.failures, { 'climate/setMode': { message: 'Rejected', tone: 'danger' } })
})

test('each member of a group has its own lane, so switching several at once keeps every one (lights and groups)', async () => {
  const { laneKey } = await import('../src/v1View.ts')
  const member = (key, isOn) => ({ inputKey: 'control', action: 'setMemberPower', args: { member: key, isOn } })
  const [sofa, hall, porch] = [member('light.sofa', true), member('light.hall', true), member('light.porch', false)]
  assert.equal(laneKey(sofa), 'control/setMemberPower#light.sofa')
  assert.equal(laneKey({ inputKey: 'light', action: 'setLevel', args: { level: 40 } }), 'light/setLevel')
  const lanes = new CommandLanes()
  assert.deepEqual([sofa, hall, porch].map((intent, index) => lanes.start('w', laneKey(intent), intent, String(index))), ['send', 'send', 'send'])
  const shown = [sofa, hall, porch].reduce((feedback, intent) => asking(feedback, intent), undefined)
  assert.deepEqual(Object.keys(shown.intents), ['control/setMemberPower#light.sofa', 'control/setMemberPower#light.hall', 'control/setMemberPower#light.porch'])
  assert.equal(shown.requested, undefined)
})

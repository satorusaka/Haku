import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2ReportValidator, v2StandardCapabilities, v2ValueValidator } from '@haku/contracts'
import { confirmationFor, dispatchConfirmationFor } from '../src/v1/modules/displays/control-contract.ts'
import { coverActs, coverReport, coverService, coverSupports } from '../src/v1/modules/integrations/providers/home-assistant/covers.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const cover = (state, attributes = {}, last_changed = '2026-12-06T08:00:00.000000+00:00') =>
  ({ entity_id: 'cover.garage', state, last_changed, attributes })
const valid = value => v2ReportValidator(v2StandardCapabilities['cover.position.v1']).safeParse(value).success

test('cover.position.v1 reports state, position, since, device class and supported actions', () => {
  const blind = cover('open', { supported_features: 15, current_position: 60.4, device_class: 'blind' })
  const report = coverReport(blind)
  assert.deepEqual(report, {
    state: 'open', position: 60, since: '2026-12-06T08:00:00.000Z', deviceClass: 'blind',
    supports: { open: true, close: true, stop: true, position: true },
  })
  assert.ok(valid(report))
  for (const state of ['open', 'closed', 'opening', 'closing']) {
    const value = coverReport(cover(state, { supported_features: 3, device_class: 'garage' }))
    assert.equal(value.state, state)
    assert.equal(value.position, null, 'a cover without a position reports null')
    assert.ok(valid(value), state)
  }
  assert.equal(coverReport(cover('unknown', { supported_features: 3 })), null)
  assert.equal(coverReport(cover('unavailable', { supported_features: 3 })), null)
  assert.equal(coverReport(cover('open', { supported_features: 3, device_class: 'trapdoor' })).deviceClass, null, 'unknown classes are left out')
  assert.equal(coverReport(cover('open', { supported_features: 3 }, null)).since, null)
  assert.equal(coverReport(cover('open', { supported_features: 4, current_position: 140 })).position, 100)
  assert.equal(coverReport(cover('open', { supported_features: 4, current_position: '35' })).position, 35)

  assert.deepEqual(coverSupports(cover('open', { supported_features: 1 | 2 | 8 })), { open: true, close: true, stop: true, position: false })
  assert.deepEqual(coverSupports(cover('open', { supported_features: 'x' })), { open: false, close: false, stop: false, position: false })
  assert.equal(coverActs(cover('open', { supported_features: 0 })), false, 'a fixed cover has nothing to show')
  assert.equal(coverActs(cover('open', { supported_features: 16 })), false, 'tilt alone stays out of this pass')
})

test('cover actions map to Home Assistant services only when the cover supports them', () => {
  const full = cover('open', { supported_features: 15, current_position: 60 })
  assert.deepEqual(coverService('open', {}, full), { domain: 'cover', service: 'open_cover' })
  assert.deepEqual(coverService('close', {}, full), { domain: 'cover', service: 'close_cover' })
  assert.deepEqual(coverService('stop', {}, full), { domain: 'cover', service: 'stop_cover' })
  assert.deepEqual(coverService('setPosition', { position: 30 }, full), { domain: 'cover', service: 'set_cover_position', service_data: { position: 30 } })
  assert.equal(coverService('setPosition', { position: 30.5 }, full), undefined)
  assert.equal(coverService('setPosition', { position: 101 }, full), undefined)
  assert.equal(coverService('setPosition', { position: 30, extra: 1 }, full), undefined)
  assert.equal(coverService('open', { now: true }, full), undefined)
  assert.equal(coverService('toggle', {}, full), undefined)
  const garage = cover('closed', { supported_features: 3 })
  assert.deepEqual(coverService('open', {}, garage), { domain: 'cover', service: 'open_cover' })
  assert.equal(coverService('stop', {}, garage), undefined, 'a cover without STOP refuses stop')
  assert.equal(coverService('setPosition', { position: 50 }, garage), undefined, 'a cover without SET_POSITION refuses a position')
  assert.equal(coverService('close', {}, cover('open', { supported_features: 1 })), undefined)

  for (const action of ['open', 'close', 'stop']) assert.ok(v2ValueValidator(v2StandardCapabilities['cover.position.v1'].actions[action].args).safeParse({}).success)
  const moved = (state, position = null) => ({ state, position, supports: { open: true, close: true, stop: true, position: true } })
  assert.equal(confirmationFor('cover.position.v1', 'open')({}, moved('opening')), true)
  assert.equal(confirmationFor('cover.position.v1', 'open')({}, moved('closed')), false)
  assert.equal(confirmationFor('cover.position.v1', 'close')({}, moved('closed')), true)
  assert.equal(confirmationFor('cover.position.v1', 'stop'), undefined, 'stop is never skipped against a lagging report')
  assert.equal(confirmationFor('cover.position.v1', 'open')({}, moved('open', 20)), false, 'stopped partway still opens')
  assert.equal(confirmationFor('cover.position.v1', 'open')({}, moved('open', 100)), true)
  assert.equal(confirmationFor('cover.position.v1', 'setPosition')({ position: 40 }, moved('open', 41)), true)
  assert.equal(confirmationFor('cover.position.v1', 'setPosition')({ position: 22 }, moved('open', 20)), true, 'a motor stops near the position')
  assert.equal(confirmationFor('cover.position.v1', 'setPosition')({ position: 40 }, moved('open', 46)), false)
  assert.equal(confirmationFor('cover.position.v1', 'setPosition')({ position: 40 }, moved('closing', 60)), false)
  // After dispatch, a position also confirms once the cover moves toward it, since travel can outlast the command.
  const sent = dispatchConfirmationFor('cover.position.v1', 'setPosition')
  assert.equal(sent({ position: 40 }, moved('closing', 60)), true)
  assert.equal(sent({ position: 40 }, moved('opening', 20)), true)
  assert.equal(sent({ position: 40 }, moved('opening', 60)), false, 'moving away is not on its way')
  assert.equal(sent({ position: 40 }, moved('open', 60)), false)
  assert.equal(sent({ position: 40 }, moved('open', 44)), true)
  assert.equal(sent({ position: 40 }, moved('open', 40)), true)
  assert.equal(dispatchConfirmationFor('cover.position.v1', 'open'), confirmationFor('cover.position.v1', 'open'))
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

test('Home Assistant covers report cover.position.v1 first, keep their generic controls, and send cover services', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const blindId = randomUUID().replaceAll('-', '')
  const garageId = randomUUID().replaceAll('-', '')
  const blind = (state, position, last_updated = '2026-12-06T08:00:00.000000+00:00') => ({
    entity_id: 'cover.study', state, last_updated, last_changed: last_updated,
    attributes: { friendly_name: 'Study shade', supported_features: 15, current_position: position, device_class: 'shade' },
  })
  const garage = (state, last_updated = '2026-12-06T08:00:00.000000+00:00') => ({
    entity_id: 'cover.garage', state, last_updated, last_changed: last_updated,
    attributes: { friendly_name: 'Garage', supported_features: 3, device_class: 'garage' },
  })
  fixture.states = [...fixture.states, blind('open', 30), garage('closed'),
    { entity_id: 'cover.fixed', state: 'open', last_updated: '2026-12-06T08:00:00Z', attributes: { friendly_name: 'Fixed', supported_features: 0 } }]
  fixture.registry = [...fixture.registry,
    { id: blindId, entity_id: 'cover.study', disabled_by: null },
    { id: garageId, entity_id: 'cover.garage', disabled_by: null },
    { id: randomUUID().replaceAll('-', ''), entity_id: 'cover.fixed', disabled_by: null },
  ]
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))

  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  const listed = Object.fromEntries(catalog.map(resource => [resource.label, [resource.capabilities, resource.icon]]))
  assert.deepEqual(listed['Study shade'], [['cover.position.v1', 'control.level.v1', 'history.state.v1'], 'blinds'])
  assert.deepEqual(listed.Garage, [['cover.position.v1', 'control.power.v1', 'history.state.v1'], 'garage_home'])
  assert.equal(listed.Fixed, undefined, 'a cover with no features is not offered')
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  const study = baseline.find(item => item.key === blindId && item.capability === 'cover.position.v1')
  assert.deepEqual(study.value, {
    state: 'open', position: 30, since: '2026-12-06T08:00:00.000Z', deviceClass: 'shade',
    supports: { open: true, close: true, stop: true, position: true },
  })
  assert.deepEqual(baseline.find(item => item.key === blindId && item.capability === 'control.level.v1').value, { level: 30, isOn: true })

  // Opening and getting there are events Smart rotate can use.
  fixture.stateChange('cover.garage', garage('opening', '2026-12-06T08:01:00.000000+00:00'), garage('closed'))
  const opening = await waitFor(() => updates.find(update => update.type === 'event' && update.key === garageId))
  assert.equal(opening.capability, 'cover.position.v1')
  assert.equal(opening.value.state, 'opening')

  const invocation = (key, action, args = {}) => ({
    invocationId: randomUUID(), key, capability: 'cover.position.v1', action, args, expiresAt: new Date(Date.now() + 2000).toISOString(),
  })
  assert.equal(session.invoke(invocation(garageId, 'stop')), false, 'a garage without STOP refuses stop')
  assert.equal(session.invoke(invocation(garageId, 'setPosition', { position: 20 })), false)
  const sent = invocation(blindId, 'setPosition', { position: 20 })
  assert.equal(session.invoke(sent), true)
  await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === sent.invocationId))
  const stop = invocation(blindId, 'stop')
  assert.equal(session.invoke(stop), true)
  await waitFor(() => updates.find(update => update.type === 'result' && update.invocationId === stop.invocationId))
  const calls = fixture.serviceCalls.filter(call => call.domain === 'cover')
  assert.deepEqual(calls.map(call => [call.service, call.service_data, call.target.entity_id]), [
    ['set_cover_position', { position: 20 }, 'cover.study'], ['stop_cover', undefined, 'cover.study'],
  ])
})

// What the extension does beyond the server's tests of it (v1-home-assistant-*.test.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startModule } from 'haku-sdk/testing'
import { fakeHomeAssistant } from '../../../apps/server/test-support/fake-ha-v1.mjs'
import config from '../haku.config.ts'
import { kinds } from '../src/settings.ts'

const root = new URL('..', import.meta.url).pathname
const now = '2026-12-22T06:20:00Z'
const state = (entity_id, value, attributes = {}) => ({ entity_id, state: value, last_updated: '2026-12-22T06:00:00.000000+00:00', attributes })
const id = number => String(number).padStart(32, '0')

/** A home with these states, each registered under a number, and the extension connected to it. */
async function start(t, states, { settings, ...options } = {}) {
  const home = await fakeHomeAssistant(t, '127.0.0.1')
  home.states = states
  home.registry = states.map(({ entity_id }, index) => ({ id: id(index), entity_id, disabled_by: null }))
  const { port } = new URL(home.origin)
  const module = await startModule({
    root, now, timeZone: 'Asia/Singapore', settings: { url: 'http://home.lan:8123', token: home.credential, ...settings },
    route: () => ({ address: '127.0.0.1', port: Number(port) }),
    respond: ({ url, headers }) => url.pathname === '/api/' ? new Response('{}', { status: home.accepts(headers.authorization?.slice(7)) ? 200 : 401 }) : new Response('', { status: 404 }),
    ...options,
  })
  t.after(() => module.stop())
  /** Hands over what arrives until something is so. */
  const until = async ready => {
    const reports = []
    for (let tries = 0; tries < 300; tries++) {
      reports.push(...await module.deliver())
      if (ready(reports)) return reports
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    assert.fail('It did not happen.')
  }
  return { home, module, until }
}
const temperature = (name, value = '21.5') => state(`sensor.${name}`, value, { friendly_name: name, unit_of_measurement: '°C', state_class: 'measurement' })
const values = reports => reports.map(({ key, value }) => [key, value?.value])

test('lists nothing, and asks for nothing, until the Owner signs in', async t => {
  const { home, module } = await start(t, [temperature('hall')], { settings: { token: '' } })
  assert.deepEqual(await module.catalog(), [])
  assert.deepEqual([module.requests.length, home.connections()], [0, 0])
})

test('signs in with the Owner’s sign-in, before a pasted token', async t => {
  const { home, module } = await start(t, [temperature('hall')], { settings: { token: 'an-old-token' }, signedIn: 'access' })
  home.accepts = token => token === 'access'
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['hall'])
})

test('a refused token is the Owner’s to replace, and is tried once', async t => {
  const { home, module } = await start(t, [temperature('hall')])
  home.accepts = () => false
  await assert.rejects(module.catalog(), { keyRejected: 'Home Assistant doesn’t accept this token.' })
  assert.equal(module.requests.length, 1)
})

test('follows only what is in use, and reports each change of it', async t => {
  const { home, module, until } = await start(t, [temperature('hall'), temperature('attic')])
  await module.catalog()
  assert.deepEqual(values(await module.follow([id(0)])), [[id(0), 21.5]])
  assert.deepEqual([home.follows('sensor.hall'), home.follows('sensor.attic')], [true, false])
  home.stateChange('sensor.attic', temperature('attic', '3'))
  home.stateChange('sensor.hall', temperature('hall', '22'))
  assert.deepEqual(values(await until(reports => reports.length)), [[id(0), 22]])

  // One that comes into use later is reported once Home Assistant says its value.
  assert.deepEqual(await module.follow([id(1)]), [])
  assert.deepEqual(values(await until(reports => reports.length)), [[id(1), 3]])
  assert.equal(home.follows('sensor.hall'), false)
})

test('asks for many states in messages Haku can take', async t => {
  const wide = Array.from({ length: 700 }, (_, index) => state(`light.wide_${index}`, 'on', { friendly_name: `Light ${index}`, supported_color_modes: ['onoff'], effect_list: Array.from({ length: 40 }, (_, effect) => `Effect number ${effect}`) }))
  const { module, until } = await start(t, wide)
  await module.catalog()
  const keys = wide.map((_, index) => id(index))
  await module.follow(keys)
  // A second look at the same ones after a drop, which starts from nothing.
  await until(() => true)
  assert.equal((await module.refresh(keys)).filter(({ capability, value }) => capability === 'control.power.v1' && value.isOn).length, 700)
  assert.deepEqual(module.logs, [])
})

test('after a drop it signs in again, asks for a new list, and reports only what was said since', async t => {
  const { home, module, until } = await start(t, [temperature('hall')])
  await module.catalog()
  await module.follow([id(0)])
  await until(() => true)
  home.disconnect()
  home.states = [temperature('hall', '19'), temperature('cellar', '12')]
  home.registry.push({ id: id(1), entity_id: 'sensor.cellar', disabled_by: null })
  await until(() => module.reloads === 1)
  assert.deepEqual((await module.catalog()).map(({ label }) => label), ['cellar', 'hall'])
  assert.deepEqual(values(await module.follow([id(0)])), [[id(0), 19]])
})

test('a home that is still starting is not listed', async t => {
  const { home, module } = await start(t, [temperature('hall')])
  home.runState = 'STARTING'
  await assert.rejects(module.catalog(), /still starting/)
  home.runState = 'RUNNING'
  assert.equal((await module.catalog()).length, 1)
})

test('an entity that is gone for a moment stays listed as unavailable, and one that is deleted goes', async t => {
  const { home, module, until } = await start(t, [temperature('hall'), temperature('attic')])
  await module.catalog()
  await module.follow([id(0), id(1)])
  await until(() => true)
  home.stateChange('sensor.hall', null)
  assert.deepEqual(values(await until(reports => reports.length)), [[id(0), undefined]])
  // Listed again meanwhile, it is still there.
  assert.equal((await module.catalog()).length, 2)
  assert.deepEqual(values(await module.follow([id(0)])), [[id(0), undefined]])
  home.registry.shift()
  home.registryChange('sensor.hall', undefined, 'remove')
  await until(() => module.reloads === 1)
  assert.deepEqual((await module.catalog()).map(({ key }) => key), [id(1)])
})

test('a new name shows without a new list', async t => {
  const { home, module, until } = await start(t, [temperature('hall')])
  await module.catalog()
  await module.follow([id(0)])
  const renamed = temperature('hall')
  renamed.attributes.friendly_name = 'Hallway'
  home.stateChange('sensor.hall', renamed)
  await until(() => module.resources[0].label === 'Hallway')
  assert.equal(module.reloads, 0)
})

test('a child device without an area takes its parent’s (HAK-695)', async t => {
  const outlet = name => state(`switch.${name}`, 'on', { friendly_name: name })
  const choice = value => JSON.stringify([{ value, label: value }])
  const { home, module } = await start(t, [outlet('Lamp'), outlet('Heater'), outlet('Fan'), outlet('Spare')], {
    settings: { bringIn: 'areas', areas: choice('kitchen'), names: 'area' },
  })
  home.areas = [{ area_id: 'kitchen', name: 'Kitchen' }, { area_id: 'bedroom', name: 'Bedroom' }]
  home.devices = [
    { id: 'strip', area_id: 'kitchen', parent_device_id: null },
    { id: 'outlet1', area_id: null, parent_device_id: 'strip' },
    { id: 'outlet2', area_id: 'bedroom', parent_device_id: 'strip' },
    // Before 2026.9, Home Assistant sent no parent.
    { id: 'older', area_id: null },
  ]
  home.registry[0].device_id = 'outlet1'
  home.registry[1].device_id = 'outlet2'
  Object.assign(home.registry[2], { device_id: 'outlet1', area_id: 'bedroom' })
  home.registry[3].device_id = 'older'
  assert.deepEqual((await module.catalog()).map(({ key, label }) => [key, label]), [[id(0), 'Kitchen · Lamp']])
})

test('answers a calendar’s dates in the household’s zone, without entries that have no real time', async t => {
  const { home, module } = await start(t, [state('calendar.family', 'off', { friendly_name: 'Family' })])
  home.serviceReply = () => ({ success: true, result: { context: {}, response: { 'calendar.family': { events: [
    { summary: 'Dinner', start: '2026-12-23T19:00:00+08:00', end: '2026-12-23T21:00:00+08:00', uid: 'abc', location: 'Home' },
    { summary: 'Holiday', start: '2026-12-24', end: '2026-12-27' },
    { summary: 'Broken', start: 'soon', end: 'later' },
  ] } } } })
  await module.catalog()
  const report = await module.calendar(id(0), '2026-12-22', '2026-12-29')
  assert.deepEqual(report.events.map(({ title, start, end, allDay, location }) => [title, start, end, allDay, location]), [
    ['Dinner', '2026-12-23T11:00:00.000Z', '2026-12-23T13:00:00.000Z', false, 'Home'], ['Holiday', '2026-12-24', '2026-12-27', true, null],
  ])
  const { start_date_time, end_date_time } = home.serviceCalls.at(-1).service_data
  assert.deepEqual([start_date_time, end_date_time], ['2026-12-21T16:00:00.000Z', '2026-12-28T16:00:00.000Z'])
})

test('answers history from the recorder, and the change of a meter from its statistics', async t => {
  const meter = state('sensor.energy', '120.5', { unit_of_measurement: 'kWh', state_class: 'total_increasing', friendly_name: 'Energy' })
  const { home, module } = await start(t, [meter, state('light.lamp', 'on')])
  const at = time => Date.parse(time) / 1000
  home.recorder = {
    'history/history_during_period': { 'sensor.energy': [{ s: '119', lu: at('2026-12-22T00:20:00Z') }, { s: 'unavailable', lu: at('2026-12-22T03:00:00Z') }, { s: '120.5', lu: at('2026-12-22T05:00:00Z') }] },
    'recorder/statistics_during_period': { 'sensor.energy': [{ start: at('2026-12-22T04:00:00Z') * 1000, end: at('2026-12-22T05:00:00Z') * 1000, change: 0.4 }] },
  }
  await module.catalog()
  const samples = await module.history(id(0), { kind: 'sample', window: '6h', resolution: 'raw', maxItems: 100 })
  assert.deepEqual(samples.samples, [{ at: '2026-12-22T00:20:00Z', value: 119 }, { at: '2026-12-22T03:00:00Z', value: null }, { at: '2026-12-22T05:00:00Z', value: 120.5 }])
  assert.equal(samples.unit, 'kWh')
  const change = await module.history(id(0), { kind: 'delta', window: '6h', resolution: 'hour', maxItems: 24 })
  assert.deepEqual(change.buckets.map(({ delta }) => delta), [0.4])
  assert.equal(await module.history(id(1), { kind: 'sample', window: '6h', resolution: 'raw', maxItems: 100 }), null, 'a light has no samples')
})

test('the Owner can switch each kind off', () => {
  assert.deepEqual(config.settings.filter(({ key }) => key.startsWith('kind')).map(({ key }) => key), Object.keys(kinds))
})

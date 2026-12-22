import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'
import { homeAssistantSettings, readHomeAssistantSettings, v1ExtensionManifestSchema } from '@haku/contracts'
import { calendarReport } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const id = () => randomUUID().replaceAll('-', '')
const entity = (entity_id, friendly_name, state = 'off', attributes = {}) =>
  ({ entity_id, state, attributes: { friendly_name, ...attributes }, last_updated: '2026-01-01T01:02:03Z' })
const choices = values => JSON.stringify(values.map(value => ({ value, label: value })))

test('the Home Assistant settings declaration is a valid connection declaration with safe defaults (HAK-390)', () => {
  const connection = v1ExtensionManifestSchema.shape.connection.safeParse({ settings: homeAssistantSettings })
  assert.equal(connection.success, true, JSON.stringify(connection.error?.issues))
  assert.deepEqual(connection.data.settings, homeAssistantSettings)
  const defaults = readHomeAssistantSettings(undefined)
  assert.equal(defaults.bringIn, 'everything')
  assert.ok(Object.values(defaults.kinds).every(Boolean))
  assert.equal(defaults.calendarDays, 7)
  assert.equal(readHomeAssistantSettings({ calendarDays: '31', kindLights: 'false', names: 'area' }).calendarDays, 31)
})

test('calendar read ahead takes the chosen number of days', () => {
  const now = Date.parse('2026-01-01T00:00:00Z')
  const event = start => ({ summary: 'Trip', start, end: start.replace('T09', 'T10') })
  const result = { response: { 'calendar.home': { events: [event('2026-01-03T09:00:00Z'), event('2026-01-20T09:00:00Z')] } } }
  assert.equal(calendarReport(result, 'calendar.home', 'Home', 'UTC', now).events.length, 1)
  assert.equal(calendarReport(result, 'calendar.home', 'Home', 'UTC', now, 31).events.length, 2)
})

test('Home Assistant brings in what the Settings tab chooses and searches areas, labels and entities', { skip: !address, timeout: 8000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const kitchenLight = entity('light.kitchen', 'Ceiling')
  const kitchenFan = entity('fan.kitchen', 'Kitchen fan')
  const bedroomLight = entity('light.bedroom', 'Bedside')
  const porchSwitch = entity('switch.porch', 'Porch')
  const garden = entity('sensor.garden', 'Garden temperature', '21', { unit_of_measurement: '°C', device_class: 'temperature' })
  const entries = {
    kitchenLight: { id: id(), entity_id: kitchenLight.entity_id, disabled_by: null, device_id: 'dev1' },
    kitchenFan: { id: id(), entity_id: kitchenFan.entity_id, disabled_by: null, area_id: 'kitchen' },
    bedroomLight: { id: id(), entity_id: bedroomLight.entity_id, disabled_by: null, area_id: 'bedroom', labels: ['night'] },
    porchSwitch: { id: id(), entity_id: porchSwitch.entity_id, disabled_by: null },
    garden: { id: id(), entity_id: garden.entity_id, disabled_by: null, hidden_by: 'user' },
  }
  fixture.states.push(kitchenLight, kitchenFan, bedroomLight, porchSwitch, garden)
  fixture.registry.push(...Object.values(entries))
  fixture.areas = [{ area_id: 'kitchen', name: 'Kitchen' }, { area_id: 'bedroom', name: 'Bedroom' }]
  fixture.labels = [{ label_id: 'night', name: 'Night' }]
  fixture.devices = [{ id: 'dev1', area_id: 'kitchen' }]

  const connect = async settings => {
    const updates = []
    const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID(), settings },
      async update => { updates.push(update) })
    t.after(() => session.close())
    for (let attempt = 0; attempt < 400 && !updates.some(update => update.type === 'baseline.end'); attempt++) await sleep(10)
    const catalog = updates.find(update => update.type === 'catalog.complete')
    assert.ok(catalog)
    return { session, labels: Object.fromEntries(catalog.resources.filter(resource => !resource.partOf).map(resource => [resource.key, resource.label])) }
  }

  // Areas, from the entity or its device; Kitchen fan already starts with its area, so it keeps its own name.
  const kitchen = await connect({
    bringIn: 'areas', areas: choices(['kitchen']), names: 'area', include: choices([entries.porchSwitch.id]), kindFans: 'true',
  })
  assert.deepEqual(kitchen.labels, {
    [entries.kitchenLight.id]: 'Kitchen · Ceiling', [entries.kitchenFan.id]: 'Kitchen fan', [entries.porchSwitch.id]: 'Porch',
  })
  assert.deepEqual(await kitchen.session.options('areas', ''), [{ value: 'bedroom', label: 'Bedroom' }, { value: 'kitchen', label: 'Kitchen' }])
  assert.deepEqual(await kitchen.session.options('labels', 'ni'), [{ value: 'night', label: 'Night' }])
  assert.deepEqual(await kitchen.session.options('include', ''), [])
  assert.deepEqual((await kitchen.session.options('exclude', 'light.bed')).map(item => item.value), [entries.bedroomLight.id])
  assert.deepEqual((await kitchen.session.options('include', 'garden'))[0], { value: entries.garden.id, label: 'Garden temperature', detail: 'sensor.garden' })

  // Labels, kinds switched off, leave out, hidden sensors.
  const night = await connect({ bringIn: 'labels', labels: choices(['night']) })
  assert.deepEqual(Object.keys(night.labels), [entries.bedroomLight.id])
  const some = await connect({ kindLights: 'false', exclude: choices([entries.porchSwitch.id]), hidden: 'true' })
  assert.deepEqual(new Set(Object.keys(some.labels)), new Set([entries.kitchenFan.id, entries.garden.id]))
  const plain = await connect(undefined)
  assert.equal(plain.labels[entries.garden.id], undefined)
  assert.equal(plain.labels[entries.kitchenLight.id], 'Ceiling')
})

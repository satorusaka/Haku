// Home Assistant's own icons (HAK-301): MDI names translated to Material Symbols for entities and mode options.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { adapterV1ResourceSchema, isIconName, materialForMdi, mdiCuratedIcons } from '@haku/contracts'
import { modeIcons, partReport } from '../src/v1/modules/integrations/providers/home-assistant/parts.ts'
import { connectHomeAssistant } from '../src/v1/modules/integrations/providers/home-assistant/session.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('MDI names translate to Material Symbols by name, alias, base icon and the hand-picked list', () => {
  assert.equal(materialForMdi('mdi:thermostat'), 'thermostat')
  assert.equal(materialForMdi('mdi:air-conditioner'), 'ac_unit', 'by MDI alias')
  assert.equal(materialForMdi('mdi:television'), 'tv')
  assert.equal(materialForMdi('mdi:lightbulb-outline'), 'lightbulb', 'an outline variant draws as its base icon')
  assert.equal(materialForMdi('mdi:fan'), 'mode_fan')
  assert.equal(materialForMdi('mdi:leaf'), 'eco')
  assert.equal(materialForMdi('mdi:water-percent'), 'humidity_percentage')
  assert.equal(materialForMdi('mdi:weather-night'), 'bedtime')
  assert.equal(materialForMdi('mdi:power'), 'power_settings_new', "Material's power is a plug")
  assert.equal(materialForMdi('fan'), 'mode_fan', 'a bare name works')
  for (const missing of ['mdi:ray-vertex', 'hass:fan', 'mdi:', '', 42, null, 'mdi:' + 'a'.repeat(200), 'mdi:__proto__', 'mdi:constructor']) {
    assert.equal(materialForMdi(missing), undefined, String(missing))
  }
  for (const [from, to] of Object.entries(mdiCuratedIcons)) assert.ok(isIconName(to), `${from} → ${to}`)
})

test("Home Assistant's mode icons fill in options Haku's tables don't know", () => {
  const icons = modeIcons({ resources: {
    climate: { _: { default: 'mdi:thermostat',
      state: { heat: 'mdi:fire', turbo: 'mdi:rocket-launch' },
      state_attributes: { fan_mode: { default: 'mdi:fan', state: { low: 'mdi:fan-speed-1', breeze: 'mdi:weather-windy', odd: 'mdi:ray-vertex' } } } } },
    light: { _: { state_attributes: { effect: { state: { rainbow: 'mdi:looks' } } } } },
    nonsense: 'yes',
  } })
  assert.deepEqual(icons, { climate: { '': { heat: 'whatshot', turbo: 'rocket_launch' }, fan_mode: { low: 'mode_fan', breeze: 'air' } } })
  assert.deepEqual(modeIcons(undefined), {})
  assert.deepEqual(modeIcons({ resources: [] }), {})
  const unit = { entity_id: 'climate.bedroom', state: 'cool', attributes: { hvac_modes: ['off', 'cool', 'turbo'], fan_mode: 'auto', fan_modes: ['auto', 'low', 'breeze', 'odd'] } }
  // Haku's own icon for low stays; breeze comes from Home Assistant; odd has none.
  assert.deepEqual(partReport('fan_mode', unit, undefined, icons).icons, { auto: 'mode_fan', low: 'speed_2', breeze: 'air' })
  // Home Assistant's HVAC modes are a fixed set Haku already draws; an option outside it isn't offered at all.
  assert.deepEqual(partReport('hvac_mode', unit, undefined, icons).icons, { off: 'power_settings_new', cool: 'ac_unit' })
})

test('the adapter schema takes a requested provider icon only in provider:name form', () => {
  const base = { key: 'a', label: 'A', capabilities: ['light.power.v1'] }
  assert.equal(adapterV1ResourceSchema.safeParse({ ...base, deviceClass: 'battery' }).success, true)
  for (const bad of ['Battery', 'carbon monoxide', '', 'x'.repeat(33)]) assert.equal(adapterV1ResourceSchema.safeParse({ ...base, deviceClass: bad }).success, false, bad)
  assert.equal(adapterV1ResourceSchema.safeParse({ ...base, requestedIcon: 'mdi:ray-vertex' }).success, true)
  for (const bad of ['ray-vertex', 'mdi:Ray', 'mdi:ray vertex', 'mdi:' + 'a'.repeat(130)]) {
    assert.equal(adapterV1ResourceSchema.safeParse({ ...base, requestedIcon: bad }).success, false, bad)
  }
})

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const result = predicate()
    if (result) return result
    await sleep(10)
  }
  assert.fail('Expected adapter update was not received.')
}

test("Home Assistant entities and modes report the icons Home Assistant shows", { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const ids = Array.from({ length: 3 }, () => randomUUID().replaceAll('-', ''))
  const at = '2026-12-04T09:00:00.000000+00:00'
  fixture.states = [
    { entity_id: 'switch.kettle', state: 'off', last_updated: at, attributes: { friendly_name: 'Kettle', icon: 'mdi:kettle', device_class: 'outlet' } },
    { entity_id: 'switch.laser', state: 'off', last_updated: at, attributes: { friendly_name: 'Laser', icon: 'mdi:ray-vertex' } },
    { entity_id: 'climate.bedroom', state: 'cool', last_updated: at, attributes: {
      friendly_name: 'Bedroom AC', supported_features: 8, hvac_modes: ['off', 'cool'], fan_mode: 'auto', fan_modes: ['auto', 'breeze'] } },
  ]
  fixture.registry = fixture.states.map((state, index) => ({ id: ids[index], entity_id: state.entity_id, disabled_by: null }))
  fixture.icons = { resources: { climate: { _: { state_attributes: { fan_mode: { state: { breeze: 'mdi:weather-windy' } } } } } } }
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() },
    async update => { updates.push(update) })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  const catalog = updates.find(update => update.type === 'catalog.complete').resources
  const kettle = catalog.find(resource => resource.key === ids[0])
  assert.equal(kettle.icon, 'kettle')
  assert.equal(kettle.requestedIcon, undefined)
  assert.equal(kettle.deviceClass, 'outlet', "Home Assistant's device class, for preset suggestions (HAK-491)")
  const laser = catalog.find(resource => resource.key === ids[1])
  assert.equal(laser.icon, 'power_settings_new', "Haku's suggestion for a switch")
  assert.equal(laser.requestedIcon, 'mdi:ray-vertex', 'the untranslated icon is kept for Studio')
  assert.equal(laser.deviceClass, undefined)
  const baseline = updates.filter(update => update.type === 'observations' && update.baseline).flatMap(update => update.observations)
  assert.deepEqual(baseline.find(item => item.key === ids[2] + '#fan_mode').value.icons, { auto: 'mode_fan', breeze: 'air' })
})

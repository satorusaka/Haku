import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'
import { providerMaxResources, iconNames, v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import { extension, connectHomeAssistant } from '../test-support/connect-home-assistant.mjs'
import { sensorCapabilities, sensorIcon, sensorNumber, sensorReport, sensorState } from '../../../extensions/home-assistant/src/sensors.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const entity = (entity_id, state, attributes = {}, last_updated = '2026-01-01T01:02:03Z') => ({ entity_id, state, attributes, last_updated })
const entry = ({ entity_id }, options = {}) => ({ entity_id, id: randomUUID().replaceAll('-', ''), disabled_by: null, ...options })
const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('Home Assistant sensor capability selection and numeric precision', () => {
  const reading = entity('sensor.temperature', '12.340', { device_class: 'temperature', unit_of_measurement: '°F' })
  assert.deepEqual(sensorCapabilities(reading), [sensorNumber])
  assert.deepEqual(sensorCapabilities(entity('sensor.total', 'unknown', { state_class: 'total' })), [sensorNumber])
  assert.deepEqual(sensorCapabilities(entity('sensor.count', '1e2')), [sensorNumber])
  assert.deepEqual(sensorCapabilities(entity('sensor.count', 'not a number'), sensorNumber), [sensorNumber])
  assert.deepEqual(sensorCapabilities(entity('sensor.enum', '1', { device_class: 'enum' })), [sensorState])
  assert.deepEqual(sensorCapabilities(entity('sensor.words', 'waiting')), [sensorState])
  assert.deepEqual(sensorCapabilities(entity('binary_sensor.door', 'unknown')), [sensorState])
  for (const device_class of ['timestamp', 'date']) assert.deepEqual(sensorCapabilities(entity('sensor.time', '2', { device_class })), [])
  assert.deepEqual(sensorCapabilities(entity('light.desk', 'off')), [])

  assert.deepEqual(sensorReport(sensorNumber, reading), { value: 12.34, digits: 3, unit: '°F', deviceClass: 'temperature' })
  for (const [requested, digits] of [[0, 0], [2, 2], [9, 6], [-1, 3], [1.5, 3]]) {
    assert.equal(sensorReport(sensorNumber, reading, requested).digits, digits)
  }
  for (const [raw, value, digits] of [['0', 0, 0], ['-0.05', -0.05, 2], ['.25e-2', 0.0025, 4], ['1.25e2', 125, 0], ['.123456789', 0.123456789, 6]]) {
    assert.deepEqual(sensorReport(sensorNumber, entity('sensor.value', raw)), { value, digits })
  }
  for (const raw of ['unavailable', 'unknown', 'broken', '', '  ', '0x10', '12W', 'NaN', 'Infinity', '1e400']) {
    assert.equal(sensorReport(sensorNumber, entity('sensor.value', raw)), null, raw)
  }
})

test('binary device classes use English Home Assistant labels and text sensors preserve their raw state', () => {
  const classes = {
    door: ['Open', 'Closed'], garage_door: ['Open', 'Closed'], window: ['Open', 'Closed'], opening: ['Open', 'Closed'],
    motion: ['Detected', 'Clear'], occupancy: ['Detected', 'Clear'], sound: ['Detected', 'Clear'], vibration: ['Detected', 'Clear'],
    gas: ['Detected', 'Clear'], smoke: ['Detected', 'Clear'], carbon_monoxide: ['Detected', 'Clear'],
    tamper: ['Tampering detected', 'Clear'], glass_break: ['Glass break detected', 'Clear'],
    moisture: ['Wet', 'Dry'], presence: ['Home', 'Away'], problem: ['Problem', 'OK'], safety: ['Unsafe', 'Safe'],
    battery: ['Low', 'Normal'], battery_charging: ['Charging', 'Not charging'], connectivity: ['Connected', 'Disconnected'],
    lock: ['Unlocked', 'Locked'], plug: ['Plugged in', 'Unplugged'], power: ['On', 'Off'], running: ['Running', 'Not running'],
    moving: ['Moving', 'Not moving'], light: ['Light detected', 'No light'], cold: ['Cold', 'Normal'], heat: ['Hot', 'Normal'],
    update: ['Update available', 'Up-to-date'], future_class: ['On', 'Off'],
  }
  for (const [deviceClass, [on, off]] of Object.entries(classes)) {
    for (const [state, label] of [['on', on], ['off', off]]) {
      assert.deepEqual(sensorReport(sensorState, entity('binary_sensor.x', state, { device_class: deviceClass })),
        { state, label, active: state === 'on', deviceClass }, deviceClass)
    }
  }
  assert.deepEqual(sensorReport(sensorState, entity('binary_sensor.generic', 'off')), { state: 'off', label: 'Off', active: false })
  for (const raw of ['unavailable', 'unknown', 'broken']) assert.equal(sensorReport(sensorState, entity('binary_sensor.x', raw)), null)
  assert.equal(sensorReport(sensorState, entity('sensor.words', 'unknown')), null)
  assert.deepEqual(sensorReport(sensorState, entity('sensor.washer', 'ready_to_start', { device_class: 'enum' })),
    { state: 'ready_to_start', label: 'Ready to start', active: null, deviceClass: 'enum' })
  const long = 'a'.repeat(63) + '🙂' + 'b'.repeat(190)
  const report = sensorReport(sensorState, entity('sensor.long', long))
  assert.equal(report.state, long)
  assert.equal(report.label, 'A' + 'a'.repeat(62))
  assert.equal(v2ReportValidator(v2StandardCapabilities[sensorState]).safeParse(report).success, true)
})

test('sensor icons use the Haku icon set and reflect low battery', () => {
  const numeric = { temperature: 'device_thermostat', humidity: 'humidity_percentage', moisture: 'water_drop', power: 'bolt', energy: 'bolt', current: 'bolt',
    voltage: 'bolt', battery: 'battery_full', illuminance: 'sunny', co2: 'air', pm25: 'air', aqi: 'air', pressure: 'speed',
    speed: 'speed', wind_speed: 'speed', signal_strength: 'wifi', future_class: 'speed' }
  const binary = { door: 'door_front', garage_door: 'door_front', window: 'blinds', opening: 'blinds', motion: 'sensor_occupied', occupancy: 'sensor_occupied', presence: 'sensor_occupied',
    moisture: 'water_drop', smoke: 'warning', gas: 'warning', carbon_monoxide: 'warning', safety: 'warning', problem: 'warning', glass_break: 'warning', tamper: 'warning',
    lock: 'lock', connectivity: 'wifi', plug: 'power', power: 'power', battery: 'battery_low', future_class: 'monitoring' }
  for (const [domain, capability, raw, table] of [['sensor', sensorNumber, '20', numeric], ['binary_sensor', sensorState, 'on', binary]]) {
    for (const [device_class, icon] of Object.entries(table)) {
      assert.ok(iconNames.includes(icon))
      assert.equal(sensorIcon(entity(domain + '.fixture', raw, { device_class }), capability), icon, device_class)
    }
  }
  assert.equal(sensorIcon(entity('sensor.battery', '19.9', { device_class: 'battery' }), sensorNumber), 'battery_low')
  assert.equal(sensorIcon(entity('sensor.words', 'idle'), sensorState), 'monitoring')
})

async function waitFor(check) {
  for (let attempt = 0; attempt < 350; attempt++) {
    const found = check()
    if (found) return found
    await sleep(10)
  }
  assert.fail('Expected Home Assistant update was not received.')
}

async function open(t, fixture, receive = async () => {}) {
  const updates = []
  const session = await connectHomeAssistant({ endpoint: fixture.origin, credential: fixture.credential, generation: randomUUID() }, async update => {
    updates.push(update)
    await receive(update)
  })
  t.after(() => session.close())
  await waitFor(() => updates.some(update => update.type === 'baseline.end'))
  return {
    session, updates,
    catalog: updates.find(update => update.type === 'catalog.complete'),
    reports: (key, baseline = false) => updates.flatMap(update => update.type === 'observations' && update.baseline === baseline
      ? update.observations.filter(report => report.key === key) : []),
  }
}

test('Home Assistant publishes sensor changes and coalesces numeric readings with a trailing report', { skip: !address, timeout: 12000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const power = entity('sensor.power', '12.3456', { friendly_name: 'Power', device_class: 'power', unit_of_measurement: 'W' })
  const battery = entity('sensor.battery', '18', { device_class: 'battery', unit_of_measurement: '%' })
  const door = entity('binary_sensor.door', 'off', { device_class: 'door' })
  const status = entity('sensor.mode', 'very_quiet', { device_class: 'enum' })
  const noisy = [
    [entity('sensor.signal', '40'), { entity_category: 'diagnostic' }],
    [entity('sensor.hidden', '3'), { hidden_by: 'user' }],
    [entity('sensor.hidden_battery', '65', { device_class: 'battery' }), { hidden_by: 'integration', entity_category: 'diagnostic' }],
    [entity('binary_sensor.config', 'off'), { entity_category: 'config' }],
    [entity('sensor.date', '2026-01-01', { device_class: 'date' }), {}],
    [entity('sensor.disabled', '5'), { disabled_by: 'user' }],
  ]
  const powerEntry = entry(power, { options: { sensor: { display_precision: 1, suggested_display_precision: 2 } } })
  const batteryEntry = entry(battery, { entity_category: 'diagnostic', options: { sensor: { display_precision: 0, suggested_display_precision: 2 } } })
  const doorEntry = entry(door)
  const statusEntry = entry(status)
  fixture.states.push(power, battery, door, status, ...noisy.map(([state]) => state))
  fixture.registry.push(powerEntry, batteryEntry, doorEntry, statusEntry, ...noisy.map(([state, options]) => entry(state, options)))
  fixture.displayRegistry = { entities: [{ ei: power.entity_id, dp: 3 }] }
  // Home Assistant lists the precision of every sensor that has one. The extension reads no single entries.
  if (extension) fixture.displayRegistry.entities.push({ ei: battery.entity_id, dp: 0 })
  const { updates, catalog, reports } = await open(t, fixture, async update => {
    if (update.type === 'observations' && !update.baseline && update.observations.some(report => report.key === fixture.registryId)) await sleep(100)
  })
  assert.ok(updates[0].capabilities.includes(sensorNumber))
  assert.ok(updates[0].capabilities.includes(sensorState))
  assert.deepEqual(new Set(catalog.resources.map(resource => resource.key)), new Set([fixture.registryId, powerEntry.id, batteryEntry.id, doorEntry.id, statusEntry.id]))
  assert.equal(catalog.resources.find(resource => resource.key === batteryEntry.id).icon, 'battery_low')
  assert.equal(catalog.resources.find(resource => resource.key === doorEntry.id).icon, 'door_front')
  assert.equal(reports(powerEntry.id, true)[0].value.digits, 3)
  assert.equal(reports(batteryEntry.id, true)[0].value.digits, 0)
  assert.deepEqual(reports(doorEntry.id, true)[0].value, { state: 'off', label: 'Closed', active: false, deviceClass: 'door' })
  assert.deepEqual(reports(statusEntry.id, true)[0].value, { state: 'very_quiet', label: 'Very quiet', active: null, deviceClass: 'enum' })

  const send = (item, state, second, attributes = item.attributes) =>
    fixture.stateChange(item.entity_id, { ...item, state, attributes, last_updated: '2026-01-01T01:02:' + second + 'Z' }, item)
  send(power, '14.78', '04')
  send(power, '15.93', '05')
  if (!extension) send(power, '14.30', '04') // Out-of-order event must never replace the trailing value.
  send(fixture.states[0], 'on', '04') // Keep the observation sink busy through the door pulse.
  send(door, 'on', '04')
  fixture.stateChange(door.entity_id, { ...door, last_updated: '2026-01-01T01:02:05Z' }, { ...door, state: 'on' })
  send(status, 'ready_to_start', '04')
  await waitFor(() => reports(doorEntry.id).length === 2 && reports(statusEntry.id).length === 1)
  assert.deepEqual(reports(doorEntry.id).map(report => report.value.label), ['Open', 'Closed'])
  assert.equal(reports(statusEntry.id)[0].value.label, 'Ready to start')
  // The extension reports each reading as it comes: only sensors in use send any.
  if (!extension) assert.equal(reports(powerEntry.id).length, 0)
  await waitFor(() => reports(powerEntry.id).at(-1)?.value.value === 15.93)
  if (!extension) assert.equal(reports(powerEntry.id).length, 1)

  powerEntry.options.sensor.display_precision = 0
  if (extension) fixture.displayRegistry = { entities: [{ ei: power.entity_id, dp: 0 }] }
  fixture.registryChange(power.entity_id, { options: { sensor: { display_precision: 3 } } })
  await waitFor(() => reports(powerEntry.id).at(-1).value.digits === 0)
  send(power, 'unknown', '06', {})
  await waitFor(() => reports(powerEntry.id).at(-1).availability === 'unavailable')
  assert.equal(reports(powerEntry.id).at(-1).capability, sensorNumber)
  assert.equal(reports(powerEntry.id).at(-1).value, null)
})

test('Home Assistant falls back to a single registry entry on older servers', { skip: !address || (extension && 'the extension needs a Home Assistant with list_for_display'), timeout: 8000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const temperature = entity('sensor.temperature', '23.451', { unit_of_measurement: '°C' })
  const registered = entry(temperature, { options: { sensor: { suggested_display_precision: 2 } } })
  fixture.states.push(temperature)
  fixture.registry.push(registered)
  fixture.displayRegistry = null
  fixture.bulkRegistry = false
  const { reports } = await open(t, fixture)
  assert.equal(reports(registered.id, true)[0].value.digits, 2)
  assert.deepEqual(fixture.registryRequests.map(request => request.type), [
    'config/entity_registry/list', 'config/entity_registry/list_for_display', 'config/entity_registry/get_entries', 'config/entity_registry/get',
  ])
})

test('a full Home Assistant catalog drops sensors first and keeps accepting controls and device parts', { skip: !address, timeout: 8000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const fan = entity('fan.indoor', 'on')
  const fanEntry = entry(fan)
  const sensors = Array.from({ length: providerMaxResources + 2 }, (_, index) => entity('sensor.sample_' + String(index).padStart(5, '0'), '25'))
  const registry = sensors.map(item => entry(item))
  fixture.displayRegistry = { entities: sensors.map(({ entity_id }) => ({ ei: entity_id, dp: 0 })) }
  fixture.states = [...sensors, fan, ...fixture.states]
  fixture.registry.push(fanEntry, ...registry)
  const { catalog, updates, session, reports } = await open(t, fixture)
  assert.equal(catalog.resources.length, providerMaxResources)
  if (!extension) assert.equal(catalog.resourcesOmitted, 4)
  assert.ok(catalog.resources.some(resource => resource.key === fixture.registryId))
  assert.ok(catalog.resources.some(resource => resource.key === fanEntry.id))
  assert.equal(catalog.resources.some(resource => resource.key === registry.at(-1).id), false)

  const last = sensors.at(-1)
  fixture.stateChange(last.entity_id, { ...last, state: '40', last_updated: '2026-01-01T01:02:04Z' }, last)
  fixture.stateChange(fan.entity_id, { ...fan, attributes: { preset_modes: ['sleep'], preset_mode: 'sleep' }, last_updated: '2026-01-01T01:02:04Z' }, fan)
  const partKey = fanEntry.id + '#preset_mode'
  await waitFor(() => reports(partKey).length)
  assert.equal(reports(registry.at(-1).id).length, 0)
  const deltas = updates.filter(update => update.type === 'resources.changed')
  assert.deepEqual(deltas[0].retiredKeys, [registry[providerMaxResources - 3].id])
  if (!extension) {
    assert.equal(deltas[0].resourcesOmitted, 5)
    assert.equal(deltas[1].upserts[0].key, partKey)
  }
  session.close()
  assert.equal(await session.closed, 'stopped')
})

import type { IconName } from '@haku/contracts'

export const sensorNumber = 'sensor.number.v1'
export const sensorState = 'sensor.state.v1'
export type SensorCapability = typeof sensorNumber | typeof sensorState

type Sensor = { entity_id: string; state: string; attributes: Record<string, unknown> }

export function isSensor(entity: string) {
  return entity.startsWith('sensor.') || entity.startsWith('binary_sensor.')
}

export function isSensorCapability(capability: string | undefined): capability is SensorCapability {
  return capability === sensorNumber || capability === sensorState
}

function numericReading(state: string) {
  // Home Assistant sends decimal strings, sometimes in scientific notation.
  const decimal = /^[+-]?(?:\d+(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(state.trim())
  const value = Number(state)
  if (!decimal || !Number.isFinite(value)) return null
  const fraction = decimal[1] ?? decimal[2] ?? ''
  return { value, digits: Math.max(0, Math.min(6, fraction.length - Number(decimal[3] ?? 0))) }
}

export function sensorCapabilities(sensor: Sensor, previous?: string): SensorCapability[] {
  if (!isSensor(sensor.entity_id)) return []
  if (sensor.entity_id.startsWith('binary_sensor.')) return [sensorState]
  const { device_class, state_class, unit_of_measurement } = sensor.attributes
  if (device_class === 'timestamp' || device_class === 'date') return []
  if (device_class === 'enum') return [sensorState]
  // Keep an established numeric binding through unknown or invalid readings, which can also lose their attributes.
  if (previous === sensorNumber || state_class || unit_of_measurement || numericReading(sensor.state)) return [sensorNumber]
  return [sensorState]
}

const opened = ['Open', 'Closed'] as const
const detected = ['Detected', 'Clear'] as const
const onOff = ['On', 'Off'] as const
// Home Assistant Core's English binary_sensor entity_component strings.
const binaryLabels: Readonly<Record<string, readonly [on: string, off: string]>> = {
  door: opened, garage_door: opened, window: opened, opening: opened,
  motion: detected, occupancy: detected, sound: detected, vibration: detected, gas: detected, smoke: detected, carbon_monoxide: detected,
  tamper: ['Tampering detected', 'Clear'], glass_break: ['Glass break detected', 'Clear'],
  moisture: ['Wet', 'Dry'], presence: ['Home', 'Away'], problem: ['Problem', 'OK'], safety: ['Unsafe', 'Safe'],
  battery: ['Low', 'Normal'], battery_charging: ['Charging', 'Not charging'], connectivity: ['Connected', 'Disconnected'],
  lock: ['Unlocked', 'Locked'], plug: ['Plugged in', 'Unplugged'], power: onOff, running: ['Running', 'Not running'],
  moving: ['Moving', 'Not moving'], light: ['Light detected', 'No light'], cold: ['Cold', 'Normal'], heat: ['Hot', 'Normal'],
  update: ['Update available', 'Up-to-date'],
}

function boundedText(text: string, limit: number) {
  // Slice in UTF-16 units, as the contract does, but don't emit a split surrogate.
  return text.slice(0, limit).replace(/[\p{Cc}\p{Cs}]/gu, ' ')
}

export function sensorReport(capability: SensorCapability, sensor: Sensor, precision?: number): Record<string, string | number | boolean | null> | null {
  const { state, attributes } = sensor
  if (state === 'unavailable' || state === 'unknown') return null
  const deviceClass = typeof attributes.device_class === 'string' && attributes.device_class
    ? boundedText(attributes.device_class, 32) : undefined
  const device: Record<string, string> = deviceClass ? { deviceClass } : {}
  if (capability === sensorNumber) {
    const number = numericReading(state)
    if (!number) return null
    const unit = typeof attributes.unit_of_measurement === 'string' ? boundedText(attributes.unit_of_measurement, 32).trim() : ''
    const digits = precision !== undefined && Number.isInteger(precision) && precision >= 0
      ? Math.min(precision, 6) : number.digits
    return { value: number.value, digits, ...device, ...(unit ? { unit } : {}) }
  }
  if (sensor.entity_id.startsWith('binary_sensor.')) {
    if (state !== 'on' && state !== 'off') return null
    const labels = deviceClass && Object.hasOwn(binaryLabels, deviceClass) ? binaryLabels[deviceClass]! : onOff
    return { state, label: labels[state === 'on' ? 0 : 1], active: state === 'on', ...device }
  }
  const raw = state.slice(0, 255).replace(/(?![\t\n])[\p{Cc}\p{Cs}]/gu, ' ')
  const words = raw.replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
  const first = String.fromCodePoint(words.codePointAt(0) ?? 32)
  const label = boundedText(first.toUpperCase() + words.slice(first.length), 64).trimEnd()
  return { state: raw, label, active: null, ...device }
}

const numberIcons: Readonly<Record<string, IconName>> = {
  temperature: 'device_thermostat', humidity: 'humidity_percentage', moisture: 'water_drop', power: 'bolt', energy: 'bolt',
  current: 'bolt', voltage: 'bolt', battery: 'battery_full', illuminance: 'sunny', co2: 'air', pm25: 'air', aqi: 'air',
  pressure: 'speed', speed: 'speed', wind_speed: 'speed', signal_strength: 'wifi',
}
const binaryIcons: Readonly<Record<string, IconName>> = {
  door: 'door_front', garage_door: 'door_front', window: 'blinds', opening: 'blinds', motion: 'sensor_occupied', occupancy: 'sensor_occupied', presence: 'sensor_occupied',
  moisture: 'water_drop', smoke: 'warning', gas: 'warning', carbon_monoxide: 'warning', safety: 'warning', problem: 'warning',
  glass_break: 'warning', tamper: 'warning', lock: 'lock', connectivity: 'wifi', plug: 'power', power: 'power', battery: 'battery_low',
}

export function sensorIcon(sensor: Sensor, capability: SensorCapability): IconName {
  const deviceClass = typeof sensor.attributes.device_class === 'string' ? sensor.attributes.device_class : ''
  if (capability === sensorNumber) {
    const reading = deviceClass === 'battery' ? numericReading(sensor.state) : null
    if (reading && reading.value < 20) return 'battery_low'
    return Object.hasOwn(numberIcons, deviceClass) ? numberIcons[deviceClass]! : 'speed'
  }
  return sensor.entity_id.startsWith('binary_sensor.') && Object.hasOwn(binaryIcons, deviceClass)
    ? binaryIcons[deviceClass]! : 'monitoring'
}

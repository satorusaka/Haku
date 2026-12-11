// Home Assistant fans as fan.control.v1 (ADR-033 amendment, fans): power, speed, preset, oscillation and direction.
// Pure functions over an entity's state, so the session and its tests share them. Fans also keep control.power.v1,
// control.level.v1 (when they have a speed) and their preset, oscillation and direction parts (ADR-036), so Switches,
// Sliders and Mode widgets placed on fans keep working.

export const fanControl = 'fan.control.v1'

type Attributes = Record<string, unknown>
export type FanState = { entity_id: string; state: string; attributes: Attributes }
type Service = { domain: 'fan'; service: string; service_data?: Record<string, unknown> }

// Home Assistant's FanEntityFeature bits.
export const fanFeatures = { speed: 1, oscillate: 2, direction: 4, preset: 8 } as const
/** The most presets a report lists. */
export const maximumFanPresets = 16
const directions = ['forward', 'reverse'] as const

const features = (value: FanState) => {
  const bits = value.attributes.supported_features
  return typeof bits === 'number' && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0
}
const has = (value: FanState, feature: keyof typeof fanFeatures) => (features(value) & fanFeatures[feature]) !== 0

/** The presets a fan lists, as text that fits a report, at most 16. */
export function fanPresets(value: FanState) {
  const listed = Array.isArray(value.attributes.preset_modes) ? value.attributes.preset_modes : []
  const presets: string[] = []
  for (const item of listed) {
    if (typeof item !== 'string' || !item.trim() || item.length > 64 || /[\p{Cc}\p{Cs}]/u.test(item) || presets.includes(item)) continue
    presets.push(item)
    if (presets.length === maximumFanPresets) break
  }
  return presets
}

/** The size of one speed in percent, from percentage_step; 1 when the fan doesn't say. */
export function fanSpeedStep(value: FanState) {
  const step = value.attributes.percentage_step
  return typeof step === 'number' && Number.isFinite(step) && step >= 1 && step <= 100 ? Math.round(step * 100) / 100 : 1
}
const speedStep = fanSpeedStep

/** What the fan takes: speed, a preset (with at least one listed), oscillation and direction. */
export function fanSupports(value: FanState) {
  return {
    speed: has(value, 'speed'),
    preset: has(value, 'preset') && fanPresets(value).length > 0,
    oscillate: has(value, 'oscillate'),
    direction: has(value, 'direction'),
  }
}

/**
 * The fan.control.v1 report, or null when the fan is neither on nor off (unknown, unavailable). Speed is 0 while off; a
 * fan with no speed reads 100 while on, as a light that doesn't dim does, so a speed slider still shows it on; a fan
 * with a speed that reports no percentage reads null.
 */
export function fanControlReport(value: FanState) {
  if (value.state !== 'on' && value.state !== 'off') return null
  const isOn = value.state === 'on'
  const supports = fanSupports(value)
  const { attributes } = value
  const percentage = typeof attributes.percentage === 'number' && Number.isFinite(attributes.percentage)
    ? Math.max(0, Math.min(100, Math.round(attributes.percentage))) : null
  const presets = supports.preset ? fanPresets(value) : []
  const preset = typeof attributes.preset_mode === 'string' && presets.includes(attributes.preset_mode) ? attributes.preset_mode : null
  return {
    isOn,
    speed: !isOn ? 0 : !supports.speed ? 100 : percentage,
    speedStep: speedStep(value),
    preset: isOn ? preset : null,
    presets,
    oscillating: supports.oscillate && typeof attributes.oscillating === 'boolean' ? attributes.oscillating : null,
    direction: supports.direction && directions.includes(attributes.direction as typeof directions[number]) ? attributes.direction as typeof directions[number] : null,
    directions: supports.direction ? [...directions] : [],
    supports,
  }
}

const only = (args: Record<string, unknown>, key: string) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : undefined

/**
 * The Home Assistant service for a fan.control.v1 action, or undefined when the fan doesn't take it or the arguments
 * don't fit. Speed 0 turns the fan off, and a fan without a speed turns on for any other; a preset must be one it lists.
 */
export function fanControlService(action: string, args: Record<string, unknown>, value: FanState): Service | undefined {
  const supports = fanSupports(value)
  if (action === 'setPower') {
    const isOn = only(args, 'isOn')
    return typeof isOn === 'boolean' ? { domain: 'fan', service: isOn ? 'turn_on' : 'turn_off' } : undefined
  }
  if (action === 'setSpeed') {
    const speed = only(args, 'speed')
    if (typeof speed !== 'number' || !Number.isInteger(speed) || speed < 0 || speed > 100) return undefined
    // A fan without a speed only switches: any speed above 0 turns it on.
    if (speed === 0) return { domain: 'fan', service: 'turn_off' }
    return supports.speed ? { domain: 'fan', service: 'set_percentage', service_data: { percentage: speed } } : { domain: 'fan', service: 'turn_on' }
  }
  if (action === 'setPreset') {
    const preset = only(args, 'preset')
    return supports.preset && typeof preset === 'string' && fanPresets(value).includes(preset)
      ? { domain: 'fan', service: 'set_preset_mode', service_data: { preset_mode: preset } } : undefined
  }
  if (action === 'setOscillating') {
    const oscillating = only(args, 'oscillating')
    return supports.oscillate && typeof oscillating === 'boolean'
      ? { domain: 'fan', service: 'oscillate', service_data: { oscillating } } : undefined
  }
  if (action === 'setDirection') {
    const direction = only(args, 'direction')
    return supports.direction && directions.includes(direction as typeof directions[number])
      ? { domain: 'fan', service: 'set_direction', service_data: { direction } } : undefined
  }
  return undefined
}

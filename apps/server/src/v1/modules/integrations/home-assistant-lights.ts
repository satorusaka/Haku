// Home Assistant lights as light.control.v1 (ADR-033 amendment, lights): power, brightness, warmth (colour temperature)
// and effects. Pure functions over an entity's state, so the session and its tests share them. Lights also keep
// light.power.v1 and the generic controls, so Light widgets, Switches and Sliders placed before this keep working.
import { lightDims } from './home-assistant-controls.ts'

export const lightControl = 'light.control.v1'
/** Only lights with a colour temperature list it, so the Warmth widget binds only to those. */
export const lightWarmth = 'light.warmth.v1'

type Attributes = Record<string, unknown>
export type LightState = { entity_id: string; state: string; attributes: Attributes }
type Service = { domain: 'light'; service: 'turn_on' | 'turn_off'; service_data?: Record<string, unknown> }

/** The most effects a report lists; Home Assistant lights can list dozens. */
export const maximumEffects = 16
// The kelvin range light.control.v1 allows. A light reporting outside it is clamped into it.
const kelvinFloor = 1000
const kelvinCeiling = 12000
// Home Assistant's LightEntityFeature.EFFECT.
const featureEffect = 4

const finite = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) ? number : undefined
}
const kelvin = (value: unknown) => {
  const number = finite(value)
  return number === undefined ? undefined : Math.max(kelvinFloor, Math.min(kelvinCeiling, Math.round(number)))
}
const modes = (value: LightState) => Array.isArray(value.attributes.supported_color_modes)
  ? value.attributes.supported_color_modes.filter((mode): mode is string => typeof mode === 'string') : []
const features = (value: LightState) => {
  const bits = value.attributes.supported_features
  return typeof bits === 'number' && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0
}

/** Whether the light has a colour temperature: Home Assistant lists color_temp among its colour modes. */
export function lightWarms(value: LightState) {
  return modes(value).includes('color_temp')
}

/** The effects a light lists, as text that fits a report, at most 16. */
export function lightEffects(value: LightState) {
  const listed = Array.isArray(value.attributes.effect_list) ? value.attributes.effect_list : []
  const effects: string[] = []
  for (const item of listed) {
    if (typeof item !== 'string' || !item.trim() || item.length > 64 || /[\p{Cc}\p{Cs}]/u.test(item) || effects.includes(item)) continue
    effects.push(item)
    if (effects.length === maximumEffects) break
  }
  return effects
}

/** Whether the light takes effects: the EFFECT feature and at least one effect listed. */
const takesEffects = (value: LightState) => (features(value) & featureEffect) !== 0 && lightEffects(value).length > 0

/** The light's warmth range, or null when it has none. Lights that report no range get Home Assistant's defaults. */
function warmthRange(value: LightState) {
  if (!lightWarms(value)) return null
  const min = kelvin(value.attributes.min_color_temp_kelvin) ?? 2000
  const max = kelvin(value.attributes.max_color_temp_kelvin) ?? 6535
  return min < max ? { min, max } : null
}

/**
 * The light.control.v1 report, or null when the light is neither on nor off (unknown, unavailable). Warmth reads null
 * kelvin while the light shows a colour (hs, xy, rgb…), so a tile says "Colour" rather than a stale number. A light that
 * doesn't dim reads 100 while on.
 */
export function lightControlReport(value: LightState) {
  if (value.state !== 'on' && value.state !== 'off') return null
  const isOn = value.state === 'on'
  const dims = lightDims(value)
  const brightness = finite(value.attributes.brightness)
  const level = !isOn ? 0 : !dims ? 100 : brightness === undefined ? 100 : Math.max(1, Math.min(100, Math.round(brightness / 255 * 100)))
  const range = warmthRange(value)
  const inWarmth = value.attributes.color_mode === 'color_temp'
  const current = isOn && inWarmth ? kelvin(value.attributes.color_temp_kelvin) : undefined
  const effects = takesEffects(value) ? lightEffects(value) : []
  const effect = isOn && typeof value.attributes.effect === 'string' && effects.includes(value.attributes.effect) ? value.attributes.effect : null
  return {
    isOn,
    level,
    warmth: range ? { kelvin: current === undefined ? null : Math.max(range.min, Math.min(range.max, current)), ...range } : null,
    effect,
    effects,
    supports: { level: dims, warmth: range !== null, effect: effects.length > 0 },
  }
}

/** The light.warmth.v1 report: power and warmth alone, or null when the light has no warmth or is neither on nor off. */
export function lightWarmthReport(value: LightState) {
  const report = lightControlReport(value)
  return report?.warmth ? { isOn: report.isOn, ...report.warmth } : null
}

const only = (args: Record<string, unknown>, key: string) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : undefined

/**
 * The Home Assistant service for a light.control.v1 action, or undefined when the light doesn't take it or the
 * arguments don't fit. Level 0 turns the light off; warmth is clamped to the light's range; an effect must be listed.
 */
export function lightControlService(action: string, args: Record<string, unknown>, value: LightState): Service | undefined {
  if (action === 'setPower') {
    const isOn = only(args, 'isOn')
    return typeof isOn === 'boolean' ? { domain: 'light', service: isOn ? 'turn_on' : 'turn_off' } : undefined
  }
  if (action === 'setLevel') {
    const level = only(args, 'level')
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100) return undefined
    if (level === 0) return { domain: 'light', service: 'turn_off' }
    return lightDims(value) ? { domain: 'light', service: 'turn_on', service_data: { brightness_pct: level } } : { domain: 'light', service: 'turn_on' }
  }
  if (action === 'setWarmth') {
    const asked = only(args, 'kelvin')
    const range = warmthRange(value)
    if (!range || typeof asked !== 'number' || !Number.isInteger(asked) || asked < kelvinFloor || asked > kelvinCeiling) return undefined
    return { domain: 'light', service: 'turn_on', service_data: { color_temp_kelvin: Math.max(range.min, Math.min(range.max, asked)) } }
  }
  if (action === 'setEffect') {
    const effect = only(args, 'effect')
    return typeof effect === 'string' && takesEffects(value) && lightEffects(value).includes(effect)
      ? { domain: 'light', service: 'turn_on', service_data: { effect } } : undefined
  }
  return undefined
}

import { reportText, temperature } from './state.ts'
import type { HomeAssistantState, ServiceCall } from './state.ts'

export const hvacModes = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'] as const
const hvacActions = ['off', 'heating', 'cooling', 'drying', 'idle', 'fan', 'preheating', 'defrosting'] as const
const names = (value: unknown, allowed?: readonly string[]) => Array.isArray(value)
  ? [...new Set(value.map(item => reportText(item, 32)).filter((item): item is string => item !== null && (!allowed || allowed.includes(item))))].slice(0, 12)
  : []

/**
 * A Home Assistant climate entity as climate.control.v1 (HAK-144). The entity's state is its HVAC mode, so "off" is power off;
 * hvac_action says what it is doing now. Temperatures are in the household's unit.
 */
export function climateReport(value: HomeAssistantState, unit = '°C') {
  const { attributes } = value
  const mode = (hvacModes as readonly string[]).includes(value.state) ? value.state : null
  const action = typeof attributes.hvac_action === 'string' && (hvacActions as readonly string[]).includes(attributes.hvac_action) ? attributes.hvac_action : null
  const min = temperature(attributes.min_temp) ?? 7
  const max = Math.max(temperature(attributes.max_temp) ?? 35, min)
  const step = typeof attributes.target_temp_step === 'number' && attributes.target_temp_step >= 0.01 && attributes.target_temp_step <= 10
    ? attributes.target_temp_step : unit === '°F' ? 1 : 0.5
  return {
    isOn: mode !== null && mode !== 'off', mode, modes: names(attributes.hvac_modes, hvacModes).slice(0, 8), action,
    current: temperature(attributes.current_temperature), target: temperature(attributes.temperature), unit, min, max, step,
    fanMode: reportText(attributes.fan_mode, 32), fanModes: names(attributes.fan_modes),
    swing: reportText(attributes.swing_mode, 32), swingModes: names(attributes.swing_modes),
    swingHorizontal: reportText(attributes.swing_horizontal_mode, 32), swingHorizontalModes: names(attributes.swing_horizontal_modes),
  }
}

/**
 * Power for a climate unit. When the unit lists off as a mode, power works through modes, since many units accept
 * climate.turn_on and turn_off without acting on them: off sets off, and on brings back the last mode that wasn't off,
 * else cool, else the first mode that isn't off. A unit without an off mode uses turn_on and turn_off.
 */
export function climatePower(isOn: boolean, current: HomeAssistantState, lastMode?: string): ServiceCall {
  const modes = names(current.attributes.hvac_modes, hvacModes)
  if (!modes.includes('off')) return { domain: 'climate', service: isOn ? 'turn_on' : 'turn_off' }
  if (!isOn) return { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'off' } }
  const on = modes.filter(mode => mode !== 'off')
  const mode = current.state !== 'off' && on.includes(current.state) ? current.state
    : lastMode && on.includes(lastMode) ? lastMode : on.includes('cool') ? 'cool' : on[0]
  return mode ? { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: mode } } : { domain: 'climate', service: 'turn_on' }
}

/** climate.control.v1 actions as Home Assistant climate services; a mode, fan or swing must be one the entity lists. */
export function climateService(action: string, args: Record<string, unknown>, current: HomeAssistantState, unit?: string, lastMode?: string): ServiceCall | undefined {
  const keys = Object.keys(args)
  if (keys.length !== 1) return undefined
  const value = args[keys[0]!]
  const { attributes } = current
  if (action === 'setPower' && typeof value === 'boolean') return climatePower(value, current, lastMode)
  if (action === 'setTarget' && typeof value === 'number' && Number.isFinite(value)) {
    const report = climateReport(current, unit)
    return value >= report.min && value <= report.max ? { domain: 'climate', service: 'set_temperature', service_data: { temperature: value } } : undefined
  }
  const choices: Record<string, [string, string, unknown]> = {
    setMode: ['set_hvac_mode', 'hvac_mode', attributes.hvac_modes], setFanMode: ['set_fan_mode', 'fan_mode', attributes.fan_modes],
    setSwing: ['set_swing_mode', 'swing_mode', attributes.swing_modes],
    setSwingHorizontal: ['set_swing_horizontal_mode', 'swing_horizontal_mode', attributes.swing_horizontal_modes],
  }
  if (!Object.hasOwn(choices, action) || typeof value !== 'string') return undefined
  const [service, field, offered] = choices[action]!
  return Array.isArray(offered) && offered.includes(value) ? { domain: 'climate', service, service_data: { [field]: value } } : undefined
}

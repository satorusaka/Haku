// Generic controls for Home Assistant entities (ADR-033): what each domain can switch, dim, set, press or choose, as
// the control.* capabilities the basic widgets bind to. Pure functions over an entity's state, so the session and
// its tests share them.
import type { IconName } from '@haku/contracts'

export const controlPower = 'control.power.v1'
export const controlLevel = 'control.level.v1'
export const controlNumber = 'control.number.v1'
export const controlPress = 'control.press.v1'
export const controlMode = 'control.mode.v1'

type Attributes = Record<string, unknown>
export type ControlState = { entity_id: string; state: string; attributes: Attributes }
type Service = { domain: string; service: string; service_data?: Record<string, unknown> }

/** The domains mapped only to generic controls (lights also report light.power.v1; see the session). */
export const controlDomains = new Set([
  'switch', 'input_boolean', 'fan', 'cover', 'input_number', 'number', 'button', 'input_button', 'scene', 'script', 'select', 'input_select',
  // Old-style groups (ADR-033 amendment, groups): switched with homeassistant.turn_on and turn_off.
  'group',
])
const powerDomains = new Set(['light', 'switch', 'input_boolean', 'fan'])
const pressDomains = new Set(['button', 'input_button', 'scene', 'script'])

const domainOf = (value: ControlState) => value.entity_id.slice(0, value.entity_id.indexOf('.'))
const features = (value: ControlState) => {
  const bits = value.attributes.supported_features
  return typeof bits === 'number' && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0
}
const finite = (value: unknown) => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) ? number : undefined
}
const percent = (value: unknown) => {
  const number = finite(value)
  return number === undefined ? undefined : Math.max(0, Math.min(100, Math.round(number)))
}
const only = (args: Record<string, unknown>, key: string) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : undefined

/**
 * Whether a light dims. Home Assistant lists its colour modes; a light whose only mode is onoff switches but doesn't
 * dim. Older integrations without colour modes dim when they report a brightness.
 */
export function lightDims(value: ControlState) {
  const modes = value.attributes.supported_color_modes
  if (Array.isArray(modes) && modes.length) return modes.some(mode => mode !== 'onoff' && mode !== 'unknown')
  return typeof value.attributes.brightness === 'number'
}

// Home Assistant feature bits: fan SET_SPEED, cover OPEN, CLOSE and SET_POSITION.
const fanSpeed = 1
const coverOpen = 1
const coverClose = 2
const coverPosition = 4

/** The domains whose groups report their members: light, switch and fan groups, and old-style groups. */
const groupDomains = new Set(['light', 'switch', 'fan', 'group'])
/** The most members Haku reads from a group. */
export const maximumGroupMembers = 1000

/**
 * A group's member entities, or undefined when the entity isn't a group (ADR-033 amendment, groups). Home Assistant's
 * light, switch and fan groups and old-style groups list their members in attributes.entity_id.
 */
export function groupMembers(value: ControlState): string[] | undefined {
  const listed = value.attributes.entity_id
  if (!groupDomains.has(domainOf(value)) || !Array.isArray(listed)) return undefined
  const members = [...new Set(listed.filter((item): item is string => typeof item === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(item) && item !== value.entity_id))]
  return members.length ? members.slice(0, maximumGroupMembers) : undefined
}

/** The control.* capabilities an entity offers, from its domain and features. */
export function controlCapabilities(value: ControlState): string[] {
  const domain = domainOf(value)
  // An old-style group switches when it is on or off; groups of people or covers (home, open) are left out.
  if (domain === 'group') return groupMembers(value) && (value.state === 'on' || value.state === 'off') ? [controlPower] : []
  if (domain === 'light') return lightDims(value) ? [controlPower, controlLevel] : [controlPower]
  if (domain === 'fan') return features(value) & fanSpeed ? [controlPower, controlLevel] : [controlPower]
  if (powerDomains.has(domain)) return [controlPower]
  if (domain === 'cover') return features(value) & coverPosition ? [controlLevel] : features(value) & (coverOpen | coverClose) ? [controlPower] : []
  if (domain === 'input_number' || domain === 'number') return [controlNumber]
  if (pressDomains.has(domain)) return [controlPress]
  if (domain === 'select' || domain === 'input_select') return [controlMode]
  return []
}

/** Whether a reachable entity has a state to report. Buttons and scenes read unknown until first pressed. */
export function controlAvailable(value: ControlState) {
  if (value.state === 'unavailable') return false
  return pressDomains.has(domainOf(value)) || value.state !== 'unknown'
}

/** An entity's report for one control capability, or null when its state doesn't give one. */
export function controlReport(capability: string, value: ControlState): Record<string, unknown> | null {
  const domain = domainOf(value)
  const { attributes } = value
  const coverIsOpen = value.state === 'open' || value.state === 'opening'
  const isOn = domain === 'cover' ? coverIsOpen : value.state === 'on'
  if (capability === controlPower) return { isOn }
  if (capability === controlLevel) {
    if (domain === 'cover') {
      const level = percent(attributes.current_position)
      return { level: level ?? (coverIsOpen ? 100 : 0), isOn: (level ?? (coverIsOpen ? 100 : 0)) > 0 }
    }
    // Home Assistant gives a light's brightness as 0-255, and a fan's speed as a percentage; both only while on.
    const raw = domain === 'light' ? finite(attributes.brightness) : finite(attributes.percentage)
    const level = !isOn || raw === undefined ? 0 : domain === 'light' ? percent(raw / 255 * 100)! : percent(raw)!
    return { level, isOn }
  }
  if (capability === controlNumber) {
    const number = finite(value.state)
    const min = finite(attributes.min)
    const max = finite(attributes.max)
    const step = finite(attributes.step)
    if (number === undefined || min === undefined || max === undefined || min > max) return null
    const unit = typeof attributes.unit_of_measurement === 'string' ? attributes.unit_of_measurement.slice(0, 32) : null
    return { value: number, min, max, step: step && step > 0 ? step : 1, unit }
  }
  if (capability === controlPress) return {}
  if (capability === controlMode) {
    const modes = Array.isArray(attributes.options)
      ? attributes.options.filter((item): item is string => typeof item === 'string' && item.length <= 64).slice(0, 16) : []
    return { mode: modes.includes(value.state) ? value.state : null, modes }
  }
  return null
}

/** The Home Assistant service for a control action, or undefined when the entity doesn't offer it. */
export function controlService(capability: string, action: string, args: Record<string, unknown>, value: ControlState): Service | undefined {
  if (!controlCapabilities(value).includes(capability)) return undefined
  const domain = domainOf(value)
  if (action === 'setPower' && (capability === controlPower || capability === controlLevel)) {
    const isOn = only(args, 'isOn')
    if (typeof isOn !== 'boolean') return undefined
    if (domain === 'group') return { domain: 'homeassistant', service: isOn ? 'turn_on' : 'turn_off' }
    if (domain === 'cover') {
      const bit = isOn ? coverOpen : coverClose
      return features(value) & bit ? { domain, service: isOn ? 'open_cover' : 'close_cover' } : undefined
    }
    return { domain, service: isOn ? 'turn_on' : 'turn_off' }
  }
  if (action === 'setLevel' && capability === controlLevel) {
    const level = only(args, 'level')
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100) return undefined
    if (domain === 'cover') return { domain, service: 'set_cover_position', service_data: { position: level } }
    // Level 0 turns a light or fan off, as Home Assistant and Apple Home treat it (HAK-99).
    if (level === 0) return { domain, service: 'turn_off' }
    return domain === 'light' ? { domain, service: 'turn_on', service_data: { brightness_pct: level } }
      : { domain, service: 'set_percentage', service_data: { percentage: level } }
  }
  if (action === 'setValue' && capability === controlNumber) {
    const number = only(args, 'value')
    const report = controlReport(controlNumber, value)
    return typeof number === 'number' && Number.isFinite(number) && report && number >= (report.min as number) && number <= (report.max as number)
      ? { domain, service: 'set_value', service_data: { value: number } } : undefined
  }
  if (action === 'press' && capability === controlPress && Object.keys(args).length === 0) {
    return { domain, service: domain === 'scene' || domain === 'script' ? 'turn_on' : 'press' }
  }
  if (action === 'setMode' && capability === controlMode) {
    const mode = only(args, 'mode')
    const report = controlReport(controlMode, value)
    return typeof mode === 'string' && report && (report.modes as string[]).includes(mode)
      ? { domain, service: 'select_option', service_data: { option: mode } } : undefined
  }
  return undefined
}

const coverIcons: Readonly<Record<string, IconName>> = {
  garage: 'garage_home', door: 'door_front', gate: 'door_front', curtain: 'curtains',
  awning: 'blinds', blind: 'blinds', shade: 'blinds', shutter: 'blinds', window: 'blinds', damper: 'blinds',
}
const mediaIcons: Readonly<Record<string, IconName>> = { tv: 'tv', speaker: 'speaker', receiver: 'speaker' }
const domainIcons: Readonly<Record<string, IconName>> = {
  light: 'lightbulb', switch: 'power_settings_new', input_boolean: 'power_settings_new', fan: 'mode_fan', cover: 'blinds',
  input_number: 'tune', number: 'tune', button: 'bolt', input_button: 'bolt', scene: 'home', script: 'play_arrow',
  select: 'settings', input_select: 'settings', group: 'home', climate: 'device_thermostat', media_player: 'music_note', calendar: 'calendar_today', todo: 'checklist', weather: 'partly_cloudy_day',
}

/**
 * The icon Haku suggests for an entity, from its domain and device class: a bulb for a light, a plug for an outlet,
 * a garage for a garage door. Names are Material Symbols names (packages/contracts/src/icons.ts).
 */
export function controlIcon(value: ControlState): IconName | undefined {
  const domain = domainOf(value)
  const deviceClass = typeof value.attributes.device_class === 'string' ? value.attributes.device_class : ''
  if (domain === 'switch' && deviceClass === 'outlet') return 'power'
  if (domain === 'cover' && Object.hasOwn(coverIcons, deviceClass)) return coverIcons[deviceClass]
  if (domain === 'media_player' && Object.hasOwn(mediaIcons, deviceClass)) return mediaIcons[deviceClass]
  return Object.hasOwn(domainIcons, domain) ? domainIcons[domain] : undefined
}

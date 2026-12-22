// Device parts for Home Assistant entities (ADR-036): a climate unit's mode, preset, fan, swing and target, a fan's
// preset, oscillation and direction, a media player's volume, each a resource of its own with one generic capability. Pure functions over an
// entity's state, so the session and its tests share them.

import type { IconName } from '@haku/contracts'
import { climateOptionIcons } from '@haku/contracts/climate-option-icons'
import { materialForMdi } from '@haku/contracts/mdi-icons'

type Attributes = Record<string, unknown>
export type PartState = { entity_id: string; state: string; attributes: Attributes }
type Service = { domain: string; service: string; service_data: Record<string, unknown> }
/** The climate unit's target as the session reads it, in the household's unit. */
export type ClimateTarget = { value: number | null; min: number; max: number; step: number; unit: string }
export type DevicePart = { name: string; label: string; capability: string }
/**
 * The icons Home Assistant shows for a domain's mode options, translated to Material Symbols (HAK-301): by state
 * attribute (`fan_mode`), then option (`low`); the entity's own state (a climate unit's HVAC mode) sits under ''.
 * Haku's own tables win; these fill in options they don't know.
 */
export type ModeIcons = Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, IconName>>>>>>

/**
 * Reads Home Assistant's `frontend/get_icons` answer for the `entity_component` category: for each domain, the icon
 * of each state of each state attribute (`climate._.state_attributes.fan_mode.state.low = "mdi:fan-speed-1"`). Icons
 * that don't translate, and anything not shaped like that, are left out.
 */
export function modeIcons(result: unknown): ModeIcons {
  const record = (value: unknown): Record<string, unknown> | undefined =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
  const domains: Record<string, Record<string, Record<string, IconName>>> = {}
  for (const [domain, component] of Object.entries(record(record(result)?.resources) ?? {})) {
    if (!Object.hasOwn(modesByDomain, domain)) continue
    const base = record(record(component)?._)
    const attributes = { ...record(base?.state_attributes), '': { state: base?.state } }
    for (const [attribute, entry] of Object.entries(attributes)) {
      for (const [option, icon] of Object.entries(record(record(entry)?.state) ?? {})) {
        const name = materialForMdi(icon)
        if (name) ((domains[domain] ??= {})[attribute] ??= {})[option] = name
      }
    }
  }
  return domains
}

const hvacModes = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only']
// Home Assistant feature bits: climate TARGET_TEMPERATURE; media player VOLUME_SET and VOLUME_MUTE.
const climateTarget = 1
const volumeSet = 4
const volumeMute = 8
// Fan OSCILLATE and DIRECTION.
const fanOscillate = 2
const fanDirection = 4

const domainOf = (value: PartState) => value.entity_id.slice(0, value.entity_id.indexOf('.'))
const features = (value: PartState) => {
  const bits = value.attributes.supported_features
  return typeof bits === 'number' && Number.isSafeInteger(bits) && bits >= 0 ? bits : 0
}
const only = (args: Record<string, unknown>, key: string) => Object.keys(args).length === 1 && Object.hasOwn(args, key) ? args[key] : undefined

/** The options a list attribute offers, as control.mode.v1 allows them: distinct strings up to 64 characters, at most 16. */
function options(value: unknown, allowed?: readonly string[]) {
  if (!Array.isArray(value)) return []
  const kept = value.filter((item): item is string => typeof item === 'string' && item.length >= 1 && item.length <= 64
    && !/[\p{Cc}\p{Cs}]/u.test(item) && (!allowed || allowed.includes(item)))
  return [...new Set(kept)].slice(0, 16)
}

/**
 * A mode row: the attribute that lists the options, the one that holds the current one, the service, and the icon and
 * name Haku suggests for known options of that attribute (ADR-036). An option the tables don't know keeps its own
 * text and no icon.
 */
type ModePart = {
  label: string; list: string; current?: string; service: string; field: string; allowed?: readonly string[]
  icons?: Readonly<Record<string, IconName>>; labels?: Readonly<Record<string, string>>
}
const onOff = { off: 'Off', on: 'On' }
/** A climate unit's mode rows: the attribute that lists the options, the one that holds the current one, and the service. */
const climateModes: Record<string, ModePart> = {
  hvac_mode: {
    label: 'Mode', list: 'hvac_modes', service: 'set_hvac_mode', field: 'hvac_mode', allowed: hvacModes,
    icons: climateOptionIcons.hvacMode,
    labels: { off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Heat/Cool', auto: 'Auto', dry: 'Dry', fan_only: 'Fan only' },
  },
  // Presets: Home Assistant's own (eco, away, boost, comfort, home, sleep, activity, none) and any the integration adds (HAK-155).
  preset_mode: {
    label: 'Preset', list: 'preset_modes', current: 'preset_mode', service: 'set_preset_mode', field: 'preset_mode',
    icons: { none: 'remove', eco: 'eco', away: 'directions_walk', boost: 'bolt', comfort: 'weekend', home: 'home', sleep: 'bed', activity: 'sensor_occupied' },
    labels: { none: 'None', eco: 'Eco', away: 'Away', boost: 'Boost', comfort: 'Comfort', home: 'Home', sleep: 'Sleep', activity: 'Activity' },
  },
  fan_mode: {
    label: 'Fan mode', list: 'fan_modes', current: 'fan_mode', service: 'set_fan_mode', field: 'fan_mode',
    icons: climateOptionIcons.fanMode,
    labels: { ...onOff, auto: 'Auto', quiet: 'Quiet', low: 'Low', medium: 'Medium', high: 'High', middle: 'Middle', top: 'Top',
      focus: 'Focus', diffuse: 'Diffuse' },
  },
  swing_mode: {
    label: 'Swing', list: 'swing_modes', current: 'swing_mode', service: 'set_swing_mode', field: 'swing_mode',
    icons: climateOptionIcons.swingMode,
    labels: { ...onOff, both: 'Both', vertical: 'Vertical', horizontal: 'Horizontal', up_down_auto: 'Up/down auto',
      highest: 'Highest', middle: 'Middle', normal: 'Normal', lowest: 'Lowest', '3d_auto': '3D Auto' },
  },
  swing_horizontal_mode: {
    label: 'Horizontal swing', list: 'swing_horizontal_modes', current: 'swing_horizontal_mode', service: 'set_swing_horizontal_mode', field: 'swing_horizontal_mode',
    icons: climateOptionIcons.swingHorizontalMode,
    labels: { ...onOff, left_right_auto: 'Auto swing', left_left: 'Left–Left', left_center: 'Left–Center',
      center_center: 'Center–Center', center_right: 'Center–Right', right_right: 'Right–Right', left_right: 'Wide',
      right_left: 'Spot', '3d_auto': '3D Auto' },
  },
}

/** Standalone fans can offer any preset; supply labels and icons for the common ones. */
const fanModes: Record<string, ModePart> = {
  preset_mode: {
    label: 'Preset', list: 'preset_modes', current: 'preset_mode', service: 'set_preset_mode', field: 'preset_mode',
    icons: { auto: 'mode_fan', sleep: 'bedtime', nature: 'eco', breeze: 'air', eco: 'eco', boost: 'bolt', quiet: 'volume_down' },
    labels: { auto: 'Auto', sleep: 'Sleep', nature: 'Nature', breeze: 'Breeze', eco: 'Eco', boost: 'Boost', quiet: 'Quiet' },
  },
}
/** A fan's direction as a mode part: Home Assistant lists no options for it, so the two are fixed. */
const fanDirections = ['forward', 'reverse'] as const
const modesByDomain: Record<string, Record<string, ModePart>> = { climate: climateModes, fan: fanModes }

/** The entity's mode row of that name, when its domain has one. */
function modePart(value: PartState, name: string) {
  const modes = modesByDomain[domainOf(value)]
  return modes && Object.hasOwn(modes, name) ? modes[name] : undefined
}

/** The parts an entity offers now, in the order Studio lists them. */
export function deviceParts(value: PartState): DevicePart[] {
  const domain = domainOf(value)
  const parts: DevicePart[] = []
  for (const [name, mode] of Object.entries(modesByDomain[domain] ?? {})) {
    if (options(value.attributes[mode.list], mode.allowed).length) parts.push({ name, label: mode.label, capability: 'control.mode.v1' })
  }
  if (domain === 'fan' && features(value) & fanOscillate) parts.push({ name: 'oscillating', label: 'Oscillate', capability: 'control.power.v1' })
  if (domain === 'fan' && features(value) & fanDirection) parts.push({ name: 'direction', label: 'Direction', capability: 'control.mode.v1' })
  if (domain === 'climate' && features(value) & climateTarget) parts.push({ name: 'temperature', label: 'Target temperature', capability: 'control.number.v1' })
  if (domain === 'media_player' && features(value) & volumeSet) parts.push({ name: 'volume', label: 'Volume', capability: 'control.level.v1' })
  return parts
}

/** A part's report, or null when the entity's state doesn't give one (no target while off, no volume while off). */
export function partReport(name: string, value: PartState, target?: ClimateTarget, haIcons?: ModeIcons): Record<string, unknown> | null {
  const { attributes } = value
  const mode = modePart(value, name)
  if (mode) {
    const modes = options(attributes[mode.list], mode.allowed)
    const current = mode.current ? attributes[mode.current] : value.state
    // Keyed by option, for the options the table knows; sent only when it knows at least one.
    const named = (table?: Readonly<Record<string, string>>) => {
      const known = modes.filter(option => table && Object.hasOwn(table, option)).map(option => [option, table![option]!] as const)
      return known.length ? Object.fromEntries(known) : undefined
    }
    const attribute = mode.current ?? ''
    const fromHa = haIcons?.[domainOf(value)]?.[attribute]
    const icons = named(fromHa ? { ...fromHa, ...mode.icons } : mode.icons)
    const labels = named(mode.labels)
    return { mode: typeof current === 'string' && modes.includes(current) ? current : null, modes, ...(icons ? { icons } : {}), ...(labels ? { labels } : {}) }
  }
  if (name === 'oscillating' && domainOf(value) === 'fan') {
    return typeof attributes.oscillating === 'boolean' ? { isOn: attributes.oscillating } : null
  }
  if (name === 'direction' && domainOf(value) === 'fan') {
    const direction = attributes.direction
    return {
      mode: fanDirections.includes(direction as typeof fanDirections[number]) ? direction : null, modes: [...fanDirections],
      icons: { forward: 'arrow_forward', reverse: 'arrow_back' }, labels: { forward: 'Forward', reverse: 'Reverse' },
    }
  }
  if (name === 'temperature' && target) {
    return target.value === null ? null : { value: target.value, min: target.min, max: target.max, step: target.step, unit: target.unit }
  }
  if (name === 'volume') {
    const volume = attributes.volume_level
    if (typeof volume !== 'number' || !Number.isFinite(volume) || volume < 0 || volume > 1) return null
    return { level: Math.round(volume * 100), isOn: attributes.is_volume_muted !== true }
  }
  return null
}

/** The Home Assistant service for a part's action, or undefined when the entity doesn't offer it. */
export function partService(name: string, action: string, args: Record<string, unknown>, value: PartState, target?: ClimateTarget): Service | undefined {
  if (!deviceParts(value).some(part => part.name === name)) return undefined
  const mode = modePart(value, name)
  if (mode) {
    const chosen = action === 'setMode' ? only(args, 'mode') : undefined
    return typeof chosen === 'string' && options(value.attributes[mode.list], mode.allowed).includes(chosen)
      ? { domain: domainOf(value), service: mode.service, service_data: { [mode.field]: chosen } } : undefined
  }
  if (name === 'oscillating') {
    const isOn = action === 'setPower' ? only(args, 'isOn') : undefined
    return typeof isOn === 'boolean' ? { domain: 'fan', service: 'oscillate', service_data: { oscillating: isOn } } : undefined
  }
  if (name === 'direction') {
    const chosen = action === 'setMode' ? only(args, 'mode') : undefined
    return fanDirections.includes(chosen as typeof fanDirections[number]) ? { domain: 'fan', service: 'set_direction', service_data: { direction: chosen } } : undefined
  }
  if (name === 'temperature') {
    const chosen = action === 'setValue' ? only(args, 'value') : undefined
    return typeof chosen === 'number' && Number.isFinite(chosen) && target && chosen >= target.min && chosen <= target.max
      ? { domain: 'climate', service: 'set_temperature', service_data: { temperature: chosen } } : undefined
  }
  if (name === 'volume') {
    if (action === 'setLevel') {
      const level = only(args, 'level')
      return typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 100
        ? { domain: 'media_player', service: 'volume_set', service_data: { volume_level: level / 100 } } : undefined
    }
    // A Slider's tap switches it on and off: for a volume, that's mute.
    const isOn = action === 'setPower' ? only(args, 'isOn') : undefined
    return typeof isOn === 'boolean' && features(value) & volumeMute
      ? { domain: 'media_player', service: 'volume_mute', service_data: { is_volume_muted: !isOn } } : undefined
  }
  return undefined
}

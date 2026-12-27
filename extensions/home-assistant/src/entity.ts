// One Home Assistant entity as Haku sees it: which capabilities it has, what it reports for each, how it is listed, and
// which service an action calls.
import type { IconName } from '@haku/contracts'
import { materialForMdi } from '@haku/contracts/mdi-icons'
import { climateReport, climateService } from './climate.ts'
import { controlAvailable, controlCapabilities, controlDomains, controlIcon, controlLevel, controlPower, controlReport, controlService, lightDims } from './controls.ts'
import { coverActs, coverPosition as cover, coverReport, coverService } from './covers.ts'
import { fanControl, fanControlReport, fanControlService } from './fans.ts'
import { historyCapabilitiesOf } from './history.ts'
import { lightControl, lightControlReport, lightControlService, lightWarms, lightWarmth, lightWarmthReport } from './lights.ts'
import { mediaReport, mediaService, mediaState } from './media.ts'
import type { ClimateTarget, DevicePart } from './parts.ts'
import { isSensor, isSensorCapability, sensorCapabilities, sensorIcon, sensorReport } from './sensors.ts'
import { domainOf } from './state.ts'
import type { HomeAssistantState, ServiceCall } from './state.ts'

/** A resource in Haku's list, as an extension names it. */
export type EntityResource = {
  key: string; label: string; capabilities: string[]; icon?: IconName; requestedIcon?: string; deviceClass?: string; partOf?: string; timed?: boolean
}

export const light = 'light.power.v1'
export const media = 'media.playback.v1'
export const calendar = 'calendar.events.v1'
/** Exact civil dates on request (HAK-327, doc 25). Never pushed: a host asks for the dates a placed widget shows. */
export const calendarRange = 'calendar.range.v1'
export const climate = 'climate.control.v1'
export const weather = 'weather.forecast.v1'
export const tasks = 'tasks.list.v1'
/** The Home Assistant entity domains Haku maps, and the capability each reports. */
const domains: Readonly<Record<string, string>> = { light, media_player: media, calendar, climate, weather, cover, todo: tasks }
/** Capabilities whose report Haku fetches from a service (an event list, a forecast, a to-do list's tasks) rather than reading it from the state. */
export const fetched = new Set([calendar, weather, tasks])

export function capabilityOf(id: string) {
  const domain = id.slice(0, id.indexOf('.'))
  return Object.hasOwn(domains, domain) ? domains[domain] : undefined
}

/** Whether Haku maps the entity's domain at all: a domain with its own capability, or one with generic controls (ADR-033). */
export function mapped(id: string) {
  return isSensor(id) || capabilityOf(id) !== undefined || controlDomains.has(id.slice(0, id.indexOf('.')))
}

/**
 * Every capability an entity reports, its primary one first. A light reports light.control.v1 first (ADR-033
 * amendment, lights), then light.power.v1 for the widgets placed before ADR-033, then the generic controls
 * (control.level.v1 only when it dims).
 */
export function capabilitiesOf(value: HomeAssistantState, previous?: string): string[] {
  const own = ownCapabilitiesOf(value, previous)
  // HAK-328: numeric sensors, binary sensors and covers also offer recorder history, read on request.
  return [...own, ...historyCapabilitiesOf(value, own)]
}

function ownCapabilitiesOf(value: HomeAssistantState, previous?: string): string[] {
  if (isSensor(value.entity_id)) return sensorCapabilities(value, previous)
  const own = capabilityOf(value.entity_id)
  if (own === light) return [lightControl, light, ...(lightWarms(value) ? [lightWarmth] : []), ...controlCapabilities(value)]
  // A fan reports fan.control.v1 first (ADR-033 amendment, fans), then the generic controls Switches and Sliders bind to.
  if (value.entity_id.startsWith('fan.')) return [fanControl, ...controlCapabilities(value)]
  // A cover reports cover.position.v1 first, then the generic controls the Sliders and Switches placed before it bind to.
  if (own === cover) return coverActs(value) ? [cover, ...controlCapabilities(value)] : []
  if (own === calendar) return [calendar, calendarRange]
  return own ? [own] : controlCapabilities(value)
}

function reportsPower(value: HomeAssistantState | null) {
  return value?.state === 'on' || value?.state === 'off'
}

/** Whether an entity's state can be reported: a light that is on or off, or any other entity Home Assistant can reach. */
export function available(value: HomeAssistantState | null) {
  if (!value) return false
  if (capabilityOf(value.entity_id) === light) return reportsPower(value)
  if (!capabilityOf(value.entity_id)) return controlAvailable(value)
  return value.state !== 'unavailable' && value.state !== 'unknown'
}

/** Home Assistant reports brightness as 0-255 while a dimmable light is on; Haku reports it as a 0-100 level (ADR-024). */
function lightReport(value: HomeAssistantState): { isOn: boolean; level?: number } {
  const isOn = value.state === 'on'
  const brightness = value.attributes.brightness
  if (isOn && typeof brightness === 'number' && Number.isFinite(brightness) && brightness >= 0 && brightness <= 255) {
    return { isOn, level: Math.round(brightness / 255 * 100) }
  }
  // Off, a light that dims reads level 0, as light.control.v1 does, so its brightness slider can turn it on (HAK-276).
  return !isOn && lightDims(value) ? { isOn, level: 0 } : { isOn }
}

/** A group's members as its reports carry them (ADR-033 amendment, groups). */
export type Members = { total: number; on: number; items: { key: string; label: string; isOn: boolean }[] }
/** The capabilities whose reports carry a group's members. */
export const memberCapabilities = new Set([controlPower, controlLevel, lightControl, fanControl])

/** What an entity reports for one of its capabilities, or null while it is unavailable. */
export function entityReport(capability: string, value: HomeAssistantState, { unit, precision, members, picture }: {
  unit?: string; precision?: number; members?: Members; picture?: (value: HomeAssistantState) => string | null
} = {}): Record<string, unknown> | null {
  if (isSensorCapability(capability)) return sensorReport(capability, value, precision)
  if (!available(value)) return null
  const report = capability.startsWith('control.') ? controlReport(capability, value)
    : capability === lightWarmth ? lightWarmthReport(value)
    : capability === fanControl ? fanControlReport(value)
    : capability === lightControl ? lightControlReport(value)
    : capability === cover ? coverReport(value)
    : capability === light ? lightReport(value)
    : capability === climate ? climateReport(value, unit) : mediaReport(value, picture)
  return report && members && memberCapabilities.has(capability) ? { ...report, members } : report ?? null
}

export function entityLabel(item: HomeAssistantState, area?: string) {
  const given = item.attributes.friendly_name
  const name = typeof given === 'string' && given.length >= 1 && given.length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(given) ? given : item.entity_id.slice(0, 120)
  if (!area || name.toLowerCase().startsWith(area.toLowerCase())) return name
  // "Area · name" (HAK-390), cut so the whole fits a label.
  return [...`${area} · ${name}`].slice(0, 120).join('').trimEnd()
}

/**
 * The resource as the catalog lists it: its name, capabilities and icon. The icon Home Assistant shows for the entity
 * (its `icon` attribute, set by the Owner or the integration) wins when it translates to Material Symbols (HAK-301);
 * otherwise Haku suggests one from the domain and device class and keeps the requested one for Studio to name.
 */
export function describe(key: string, item: HomeAssistantState, capabilities: string[], area?: string): EntityResource {
  const capability = capabilities[0]
  const requested = item.attributes.icon
  const translated = materialForMdi(requested)
  const icon = translated ?? (isSensorCapability(capability) ? sensorIcon(item, capability) : controlIcon(item))
  // Home Assistant's device class (HAK-491), such as battery or energy, so Studio can suggest the entity for a preset.
  const deviceClass = item.attributes.device_class
  return {
    key, label: entityLabel(item, area), capabilities, ...(icon ? { icon } : {}),
    ...(!translated && typeof requested === 'string' && requested.length <= 128 && /^[a-z0-9]+:[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(requested) ? { requestedIcon: requested } : {}),
    ...(typeof deviceClass === 'string' && /^[a-z0-9_]{1,32}$/.test(deviceClass) ? { deviceClass } : {}),
  }
}

/** A part's resource: the device's name and the part's, cut so the whole fits a label. */
export function describePart(device: EntityResource, part: DevicePart): EntityResource {
  const suffix = ' · ' + part.label
  const name = [...device.label].slice(0, 120 - suffix.length).join('').trimEnd()
  return {
    key: device.key + '#' + part.name, label: name + suffix, capabilities: [part.capability], partOf: device.key,
    ...(device.icon ? { icon: device.icon } : {}),
  }
}

/** The climate unit's target as a part reports it. */
export function climateTarget(value: HomeAssistantState, unit?: string): ClimateTarget | undefined {
  if (!value.entity_id.startsWith('climate.')) return undefined
  const report = climateReport(value, unit)
  return { value: report.target, min: report.min, max: report.max, step: report.step, unit: report.unit }
}

/** The Home Assistant service call for an action, or undefined when the entity doesn't offer it. */
export function serviceFor(
  { capability, action, args }: { capability: string; action: string; args: Record<string, unknown> }, state: HomeAssistantState, unit?: string, lastMode?: string,
): ServiceCall | undefined {
  if (capability.startsWith('control.')) return controlService(capability, action, args, state)
  if (capability === cover) return coverService(action, args, state)
  if (capability === fanControl) return fanControlService(action, args, state)
  if (capability === lightControl) return lightControlService(action, args, state)
  if (capability === lightWarmth) return action === 'setWarmth' ? lightControlService(action, args, state) : undefined
  if (capability === light) {
    if (action === 'setLevel') {
      // Brightness as a percentage; level 0 turns the light off, as Home Assistant and Apple Home treat it (HAK-99).
      const { level } = args
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100 || Object.keys(args).length !== 1) return undefined
      return level === 0 ? { domain: 'light', service: 'turn_off' } : { domain: 'light', service: 'turn_on', service_data: { brightness_pct: level } }
    }
    return action === 'setPower' && typeof args.isOn === 'boolean' && Object.keys(args).length === 1
      ? { domain: 'light', service: args.isOn ? 'turn_on' : 'turn_off' } : undefined
  }
  if (capability === climate) return climateService(action, args, state, unit, lastMode)
  return capability === media ? mediaService(action, args, state) : undefined
}

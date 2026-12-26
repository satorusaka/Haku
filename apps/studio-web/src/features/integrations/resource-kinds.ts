import type { IntegrationResource } from "@/api/client"

/** What a resource is, in the words Home Assistant's own settings use, with a Material Symbol. */
export type ResourceKind = { id: string; label: string; icon: string | null }

const kinds: (ResourceKind & { capabilities: string[] })[] = [
  { id: "lights", label: "Lights", icon: "lightbulb", capabilities: ["light.power.v1", "light.control.v1", "light.warmth.v1"] },
  { id: "climate", label: "Climate", icon: "thermostat", capabilities: ["climate.control.v1"] },
  { id: "media", label: "Media players", icon: "speaker", capabilities: ["media.playback.v1"] },
  { id: "covers", label: "Covers", icon: "blinds", capabilities: ["cover.position.v1"] },
  { id: "fans", label: "Fans", icon: "mode_fan", capabilities: ["fan.control.v1"] },
  { id: "calendars", label: "Calendars", icon: "calendar_month", capabilities: ["calendar.events.v1", "calendar.range.v1"] },
  { id: "tasks", label: "To-do lists", icon: "checklist", capabilities: ["tasks.list.v1"] },
  { id: "weather", label: "Weather", icon: "partly_cloudy_day", capabilities: ["weather.forecast.v1"] },
  { id: "sensors", label: "Sensors", icon: "sensors", capabilities: ["sensor.number.v1", "sensor.state.v1"] },
  // Last: a light or a fan also has these.
  { id: "switches", label: "Switches and controls", icon: "toggle_on", capabilities: ["control.power.v1", "control.level.v1", "control.number.v1", "control.mode.v1", "control.press.v1"] },
]
/** The order they are shown in; an extension's own kinds follow. */
const order = ["lights", "switches", "climate", "media", "covers", "fans", "sensors", "calendars", "tasks", "weather"]

/** An extension's own capability by the last part of its name: "Library" for haku.immich.library.v1. */
function ownKind(capability: string): ResourceKind {
  const words = (capability.split(".").at(-2) ?? capability).replaceAll("-", " ")
  return { id: capability, label: words[0]!.toUpperCase() + words.slice(1), icon: null }
}

/** The first kind the capabilities make it. An extension's own capability says more than a sensor or switch beside it. */
export function kindOf(capabilities: readonly string[]): ResourceKind {
  const own = capabilities.find(name => !kinds.some(kind => kind.capabilities.includes(name)))
  if (own) return ownKind(own)
  const { id, label, icon } = kinds.find(kind => kind.capabilities.some(name => capabilities.includes(name))) ?? { id: "other", label: "Other", icon: null }
  return { id, label, icon }
}

const place = (kind: ResourceKind) => { const index = order.indexOf(kind.id); return index < 0 ? order.length : index }
const inOrder = (first: ResourceKind, second: ResourceKind) => place(first) - place(second) || first.label.localeCompare(second.label)

/** Every kind a provider with these capabilities offers. */
export const kindsOf = (capabilities: readonly string[]) =>
  [...new Map(capabilities.map(name => kindOf([name])).map(kind => [kind.id, kind])).values()].sort(inOrder)

/** Which kind each resource is listed under: a device part goes with its device (ADR-036). */
export function resourceKinds(resources: readonly IntegrationResource[]) {
  const byId = new Map(resources.map(resource => [resource.id, resource]))
  return new Map(resources.map(resource => [resource.id, kindOf((resource.partOf === undefined ? resource : byId.get(resource.partOf) ?? resource).capabilities)]))
}

/** The kinds a connection has, each with how many resources, without retired ones. */
export function countKinds(resources: readonly IntegrationResource[]) {
  const of = resourceKinds(resources)
  const counts = new Map<string, ResourceKind & { count: number }>()
  for (const resource of resources) {
    if (resource.availability === "retired") continue
    const kind = of.get(resource.id)!
    counts.set(kind.id, { ...kind, count: (counts.get(kind.id)?.count ?? 0) + 1 })
  }
  return [...counts.values()].sort(inOrder)
}

/** "Lights, sensors, climate +6". */
export function kindSummary(all: readonly ResourceKind[], most = 3) {
  const labels = all.map(({ label }, index) => index ? label[0]!.toLowerCase() + label.slice(1) : label)
  return labels.slice(0, most).join(", ") + (labels.length > most ? ` +${labels.length - most}` : "")
}

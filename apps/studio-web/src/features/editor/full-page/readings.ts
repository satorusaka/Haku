// What the complication picker offers (doc 39): readings, not complications. A reading is a complication with its resource
// already chosen, so a place is filled in one tap and shows its value before it is picked.
import { v1BoundResourceIds, v1HouseholdBinding, v1HouseholdBindingFor, v1HouseholdFollows, type V1Binding, type V1ResolvedHouseholdDefaults } from "@haku/contracts"
import { listInputLimit, type ComplicationManifest } from "@haku/contracts/widgets"
import type { CatalogEntry, ComplicationCatalog, PlacedComplication } from "../catalog"
import { settingDefaults } from "../settings/widget-setting"
import { startingResource } from "../starting-resources"
import { bindResource, type BindableLight } from "../widget-inspector"

export type Reading = Pick<PlacedComplication, "definitionId" | "settings" | "bindings"> & {
  id: string; name: string; manifest: ComplicationManifest
  /** The resource it is named after; none for one of the household's, or that needs no resource. */
  resource?: BindableLight
  /** A kind below, the integration its resource comes from, or the extension that brings it. */
  group: string
  extension?: { id: string; title: string }
}
export type ReadingGroup = { id: string; title: string; items: Reading[] }

/** The groups for readings that aren't about one device, in the order they show. */
export const kinds = [
  { id: "time", title: "Time & date" }, { id: "weather", title: "Weather" }, { id: "calendar", title: "Calendars" },
  { id: "tasks", title: "To-do lists" }, { id: "media", title: "Media" }, { id: "haku", title: "Haku" }, { id: "other", title: "Other" },
] as const
const kindOf = (capability: string | undefined) => capability === undefined ? "time" : kinds.find(kind => capability.startsWith(kind.id + "."))?.id ?? "other"

/** The input a complication is about: its first required one. */
export const mainInput = (manifest: Pick<ComplicationManifest, "inputs">) => {
  const inputs = Object.entries(manifest.inputs)
  return inputs.find(([, input]) => !input.optional) ?? inputs[0]
}
const offers = (resources: readonly BindableLight[], capability: string) =>
  resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")

/** Every reading that fits a place: one per device for what a device says, and one for what the household has. */
export function readingsOf(catalog: ComplicationCatalog, accepts: readonly string[], resources: readonly BindableLight[],
  household: V1ResolvedHouseholdDefaults | undefined): Reading[] {
  const readings = [...catalog.values()].filter(({ manifest }) => accepts.includes(manifest.shape)).flatMap((entry): Reading[] => {
    const { manifest, extension } = entry
    const icons = new Set(Object.entries(manifest.settings).flatMap(([key, setting]) => setting.kind === "icon" ? [key] : []))
    // Its other inputs start as a new widget's do (HAK-665).
    const others = Object.fromEntries(Object.entries(manifest.inputs).map(([key, input]) => {
      if (v1HouseholdFollows(input.capability)) return [key, v1HouseholdBinding]
      const found = startingResource(input, resources)
      return [key, found ? input.multiple ? [found.id] : found.id : null]
    }))
    const reading = (group: string, binding?: V1Binding, resource?: BindableLight, name = entry.title): Reading => {
      const start = { id: "", definitionId: entry.id, settings: settingDefaults(manifest.settings), bindings: others }
      const { settings, bindings } = main && binding !== undefined
        ? bindResource(start, entry as unknown as CatalogEntry, resources, main[0], binding, icons) : start
      return { id: [entry.id, resource?.id].filter(Boolean).join(":"), definitionId: entry.id, name, manifest, group, settings, bindings, ...(resource ? { resource } : {}), ...(extension ? { extension } : {}) }
    }
    const main = mainInput(manifest)
    if (!main) return [reading(extension?.id ?? "time")]
    const [, input] = main, known = kindOf(input.capability), kind = known === "other" ? extension?.id ?? known : known
    if (v1HouseholdFollows(input.capability)) {
      return household && v1HouseholdBindingFor(input.capability, Boolean(input.multiple), household) ? [reading(kind, v1HouseholdBinding)] : []
    }
    const found = offers(resources, input.capability)
    if (!found.length) return input.optional ? [reading(kind, null)] : []
    if (input.multiple) return [reading(kind === extension?.id && new Set(found.map(item => item.integrationId)).size === 1 ? found[0]!.integrationId ?? kind : kind, found.slice(0, listInputLimit(input)).map(item => item.id))]
    // Only one can say it, such as Haku's status: the reading is named after what it says.
    const named = Object.hasOwn(manifest.settings, "label") || found.length > 1
    // An extension can say several things about one device, so its readings keep their own names.
    const nameOf = (item: BindableLight) => extension ? found.length > 1 ? `${entry.title} · ${item.label}` : entry.title : named ? item.label : entry.title
    return found.map(item => reading(kind === "haku" ? kind : item.integrationId ?? item.integrationName ?? "other", item.id, item, nameOf(item)))
  })
  // Whether a device is on is worth showing only when nothing else says more about it, such as a blind's position.
  const general = (item: Reading) => Boolean(mainInput(item.manifest)?.[1].capability.startsWith("control."))
  const told = new Set(readings.flatMap(item => item.resource && !general(item) ? [item.resource.id] : []))
  return readings.filter(item => !item.resource || !general(item) || !told.has(item.resource.id))
}

const byName = new Intl.Collator(undefined, { numeric: true })

/** Readings under what they are about: the household's kinds first, then each integration by name. */
export function readingGroups(readings: readonly Reading[]): ReadingGroup[] {
  const all = new Map<string, Reading[]>()
  for (const item of readings) all.set(item.group, [...all.get(item.group) ?? [], item])
  const integrations = [...all].filter(([id]) => !kinds.some(kind => kind.id === id))
    .map(([id, items]) => ({ id, title: items.find(item => item.resource)?.resource?.integrationName ?? items[0]!.extension?.title ?? "Devices", items: [...items].sort((a, b) => byName.compare(a.name, b.name)) }))
    .sort((a, b) => byName.compare(a.title, b.title))
  return [...kinds.flatMap(kind => all.has(kind.id) ? [{ ...kind, items: all.get(kind.id)! }] : []), ...integrations]
}

const suggestedKeys = ["haku.outside-temperature", "haku.next-event", "haku.next-rain", "haku.sunset", "haku.next-to-do", "haku.now-playing-reading"]
const suggestedDevices = ["temperature", "door", "lock", "humidity", "power"]
/** The most useful readings that say something now, a few of each: what it plans, then one of each common sensor. */
export function suggestedReadings(readings: readonly Reading[], says: (item: Reading) => boolean = () => true, limit = 8): Reading[] {
  return [
    ...suggestedKeys.map(key => readings.find(item => item.manifest.key === key && says(item))),
    ...suggestedDevices.map(kind => readings.find(item => item.resource?.deviceClass === kind && says(item))),
  ].filter(item => item !== undefined).slice(0, limit)
}

/** Readings that have every word of a search in their name, their kind or their integration. */
export function searchReadings(groups: readonly ReadingGroup[], query: string): ReadingGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return groups.flatMap(group => {
    const items = group.items.filter(item => {
      const text = `${item.name} ${item.manifest.title} ${group.title}`.toLowerCase()
      return words.every(word => text.includes(word))
    })
    return items.length ? [{ ...group, items }] : []
  })
}

/** The reading a filled place shows, or none when its resource is no longer offered. */
export function readingIn(readings: readonly Reading[], item: PlacedComplication | undefined): Reading | undefined {
  if (!item) return undefined
  return readings.find(reading => {
    if (reading.definitionId !== item.definitionId) return false
    const main = mainInput(reading.manifest)
    return !reading.resource || !main || v1BoundResourceIds(item.bindings[main[0]])[0] === reading.resource.id
  })
}

/** What a filled place is called: its own name, else what it reads. */
export function complicationName(item: PlacedComplication, title: string): string {
  const { label } = item.settings
  return typeof label === "string" && label.trim() ? label : title
}

import type { V1IntegrationReplacementPlan } from "@haku/contracts"
import { capabilityLabel } from "./capability-label"

type Plan = V1IntegrationReplacementPlan
type Resource = Plan["resources"][number]
/** What the Owner picked over the suggestions: a new resource, or null to keep the old one. */
export type Picks = Readonly<Record<string, string | null>>

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`

/** The resource that takes this one's place, or null while it is kept. */
export const choiceFor = (resource: Resource, picks: Picks) =>
  Object.hasOwn(picks, resource.id) ? picks[resource.id]! : resource.match?.resourceId ?? null

export type Standing = { state: "match" | "check" | "chosen" | "none"; note?: string }
const doubts = {
  name: "The name is different.", kind: "It measures something else.", several: "More than one has this name.",
}
export function standingOf(resource: Resource, picks: Picks): Standing {
  const choice = choiceFor(resource, picks)
  if (!choice) return { state: "none" }
  if (choice !== resource.match?.resourceId) return { state: "chosen" }
  return resource.match.doubt ? { state: "check", note: doubts[resource.match.doubt] } : { state: "match" }
}

/** New resources that can do everything the old one's widgets need. */
export const candidatesFor = (plan: Plan, resource: Resource) =>
  plan.candidates.filter(candidate => resource.needs.every(name => candidate.capabilities.includes(name)))

export function typeOf(resource: Resource) {
  const label = resource.needs.map(capabilityLabel).find(Boolean) ?? "resource"
  return label[0]!.toUpperCase() + label.slice(1)
}

export const usesOf = (resource: Resource) => [
  resource.widgetCount ? plural(resource.widgetCount, "widget") : "", resource.householdDefault ? "Household default" : "",
].filter(Boolean).join(" · ")

/** "11 widgets on 3 displays", "Photos on 2 displays", or null when nothing uses the connection. */
export function usedBy(plan: Plan) {
  const widgets = plan.displays.reduce((total, display) => total + display.widgets.length, 0)
  const photos = plan.photoDisplays ? `photos on ${plural(plan.photoDisplays, "display")}` : ""
  if (widgets) return `${plural(widgets, "widget")} on ${plural(plan.displays.length, "display")}${photos && `, ${photos}`}`
  if (photos) return photos[0]!.toUpperCase() + photos.slice(1)
  return plan.resources.some(resource => resource.householdDefault) ? "Household defaults" : null
}

/** What replacing changes on each display, leaving out displays it doesn't touch. */
export function displayChanges(plan: Plan, picks: Picks) {
  const swapped = new Set(plan.resources.filter(resource => choiceFor(resource, picks)).map(resource => resource.id))
  return plan.displays.map(display => ({
    id: display.id, name: display.name,
    moved: display.widgets.filter(ids => ids.some(id => swapped.has(id))).length,
    kept: display.widgets.filter(ids => !ids.some(id => swapped.has(id))).length,
  })).filter(display => display.moved)
}

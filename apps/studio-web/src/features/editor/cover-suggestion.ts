// Which cover widget suits a cover (ADR-033 amendment, covers). Studio suggests Garage door for garage doors, gates and
// doors, Blind for blinds, shades, curtains and shutters that report a position, and Cover for the rest. Any of the
// three binds to any cover; the suggestion only says which reads best.
import type { BindableLight } from "./widget-inspector"

export const coverCapability = "cover.position.v1"
export const coverWidgets = { "haku.garage": "Garage door", "haku.blind": "Blind", "haku.cover": "Cover" } as const
export type CoverWidgetKey = keyof typeof coverWidgets

const doorClasses = new Set(["garage", "gate", "door"])
const blindClasses = new Set(["blind", "shade", "curtain", "shutter"])
// Without a report (the resource list before Studio reads values), the icon the integration suggests stands in.
const doorIcons = new Set(["garage_home", "door_front"])
const blindIcons = new Set(["curtains"])

/** The cover widget that suits a resource, from its device class (else its icon) and whether it reports a position. */
export function suggestedCoverWidget(resource: Pick<BindableLight, "icon" | "values">): CoverWidgetKey {
  const report = resource.values?.[coverCapability]
  const fields = report && typeof report === "object" ? report as { deviceClass?: unknown; supports?: { position?: unknown } } : undefined
  const deviceClass = typeof fields?.deviceClass === "string" ? fields.deviceClass : undefined
  const positions = fields?.supports?.position
  if (deviceClass ? doorClasses.has(deviceClass) : doorIcons.has(resource.icon ?? "")) return "haku.garage"
  if ((deviceClass ? blindClasses.has(deviceClass) : blindIcons.has(resource.icon ?? "")) && positions !== false) return "haku.blind"
  return "haku.cover"
}

/** A note for the inspector when another cover widget suits the bound cover better, else undefined. */
export function coverSuggestion(widgetKey: string | undefined, resource: Pick<BindableLight, "icon" | "values" | "capabilities"> | undefined) {
  if (!resource || !widgetKey || !Object.hasOwn(coverWidgets, widgetKey) || !resource.capabilities.includes(coverCapability)) return undefined
  const suggested = suggestedCoverWidget(resource)
  return suggested === widgetKey ? undefined : `The ${coverWidgets[suggested]} widget suits this cover best. Any cover widget works with it.`
}

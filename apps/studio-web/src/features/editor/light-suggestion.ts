// Which widget suits a light (ADR-033 amendment, lights). Studio suggests Light for a light that reports
// light.control.v1 when a Switch, Icon switch or Slider is bound to it: Light dims, takes the light's warmth and opens a
// drawer with warmth and effects. The basic controls still work with it; the suggestion only says which reads best.
import type { BindableLight } from "./widget-inspector"

export const lightControlCapability = "light.control.v1"
const basicControls = new Set(["haku.switch", "haku.icon-switch", "haku.slider"])

/** A note for the inspector when the Light widget suits the bound light better, else undefined. */
export function lightSuggestion(widgetKey: string | undefined, resource: Pick<BindableLight, "capabilities"> | undefined) {
  if (!resource || !widgetKey || !basicControls.has(widgetKey) || !resource.capabilities.includes(lightControlCapability)) return undefined
  return "The Light widget suits this light best: it dims, takes the light's warmth and has its effects. This widget works with it too."
}

// Fans (ADR-033 amendment, fans): Studio suggests Fan for a fan that reports fan.control.v1 when a Switch, Icon switch or
// Slider is bound to it, since Fan shows the speed and preset and opens a drawer with them, oscillation and direction.
export const fanControlCapability = "fan.control.v1"

/** A note for the inspector when the Fan widget suits the bound fan better, else undefined. */
export function fanSuggestion(widgetKey: string | undefined, resource: Pick<BindableLight, "capabilities"> | undefined) {
  if (!resource || !widgetKey || !basicControls.has(widgetKey) || !resource.capabilities.includes(fanControlCapability)) return undefined
  return "The Fan widget suits this fan best: it shows the speed and preset and has oscillation and direction. This widget works with it too."
}

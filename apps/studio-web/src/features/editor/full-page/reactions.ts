// What each Events row offers (HAK-264, Extension Runtime doc 11). An alarm shows as a cover or not at all, and only
// the Owner can turn it off; everything else offers Cover, Rotate and Off to anyone.
export type Reaction = "cover" | "rotate" | "off"
export type ReactionOption = { value: Reaction; label: string; disabled?: boolean }

const labels: Record<Reaction, string> = { cover: "Cover", rotate: "Rotate", off: "Off" }

export function reactionOptions(urgency: "normal" | "critical", role: "owner" | "editor"): ReactionOption[] {
  if (urgency !== "critical") return (["cover", "rotate", "off"] as const).map(value => ({ value, label: labels[value] }))
  return [{ value: "cover", label: labels.cover }, { value: "off", label: labels.off, disabled: role !== "owner" }]
}

/** The hint under a row, when there is one: why Off is unavailable, or that the integration's choice caps this one. */
export function reactionHint(urgency: "normal" | "critical", role: "owner" | "editor", capped: boolean) {
  if (urgency === "critical" && role !== "owner") return "Only the Owner can turn alarms off."
  if (capped) return "Off for this integration, so off on every display."
  return undefined
}

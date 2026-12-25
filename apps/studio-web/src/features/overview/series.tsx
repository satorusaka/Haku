// Series colours come from the Studio tokens, so they follow light and dark themes. The Tailwind theme is inline, so
// charts read the underlying custom properties directly.
const cta = "var(--haku-studio-primary-cta)"
const muted = "var(--haku-studio-text-tertiary)"
export const series = {
  ready: cta, stale: "var(--warning)", unavailable: muted,
  publishing: cta, sharing: "var(--chart-1)", people: "var(--chart-4)", integrations: "var(--chart-3)",
  displays: "var(--chart-5)", other: muted,
}
export const resources = [
  { label: "Live", now: "resourcesReady", color: series.ready },
  { label: "Stale", now: "resourcesStale", color: series.stale },
  { label: "No data", now: "resourcesUnavailable", color: series.unavailable },
] as const
export const outcomes = [
  { key: "confirmed", label: "Confirmed", color: cta },
  { key: "different", label: "Mismatch", color: "var(--warning)" },
  { key: "unknown", label: "No reply", color: "var(--chart-4)" },
  { key: "failed", label: "Failed", color: "var(--destructive)" },
  { key: "canceled", label: "Canceled", color: muted },
] as const
export const activityKeys = ["publishing", "sharing", "people", "integrations", "displays", "other"] as const
export const activityLabels: Record<(typeof activityKeys)[number], string> = {
  publishing: "Publishing", sharing: "Sharing", people: "People", integrations: "Integrations", displays: "Displays", other: "Other",
}

export function Dot({ color }: { color: string }) {
  return <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
}

import { ReloadIcon as RefreshIcon } from "@hugeicons/core-free-icons"
import { SearchField } from "@/components/haku/search-field"
import { StudioIcon } from "@/components/haku/icon"
import type { ReactNode } from "react"
import type { Integration, IntegrationResource } from "@/api/client"
import { Button } from "@/components/ui/button"
import { useProviders } from "./data"
import { LabelBadge, StatusBadge } from "@/shell/status-badge"

type Kinded = Pick<Integration, "extensionId">

/** "Built-in" for what comes with Haku, "Extension" for what the Owner installed. */
export function useKindLabel() {
  const providers = useProviders().data
  return ({ extensionId }: Kinded) =>
    providers?.some(provider => provider.extensionId === extensionId && provider.builtIn) ? "Built-in" : "Extension"
}

export const SourceBadge = ({ builtIn }: { builtIn: boolean }) => <LabelBadge>{builtIn ? "Built-in" : "Extension"}</LabelBadge>

export const statusLabel: Record<Integration["status"], string> = {
  connecting: "Connecting",
  ready: "Connected",
  offline: "Offline",
  invalidCredentials: "Sign-in refused",
  incompatible: "Incompatible",
  disabled: "Disabled",
}

export function ConnectionStatus({ status, apiKey, blocked }: {
  status: Integration["status"]
  /** Whether it signs in with an API key. */
  apiKey?: boolean
  /** Why its extension was blocked (HAK-764). */
  blocked?: string | null
}) {
  if (blocked && status !== "disabled") return <StatusBadge tone="danger">Blocked</StatusBadge>
  const tone = status === "ready" ? "positive" : status === "offline" ? "warning"
    : status === "invalidCredentials" || status === "incompatible" ? "danger" : "neutral"
  return <StatusBadge tone={tone} busy={status === "connecting"}>{apiKey && status === "invalidCredentials" ? "API key refused" : statusLabel[status]}</StatusBadge>
}

/** Connections that need the Owner come first, then the rest, by name. */
export const byUrgency = (first: Integration, second: Integration) => urgency(first) - urgency(second) || first.name.localeCompare(second.name)
/** Whether it stopped working. */
export const urgent = (integration: Integration) => urgency(integration) < 2
const urgency = ({ status }: Integration) => status === "invalidCredentials" || status === "incompatible" ? 0 : status === "offline" ? 1 : 2

export function ResourceStatus({ availability }: { availability: IntegrationResource["availability"] }) {
  const label = { ready: "Ready", stale: "Stale", unavailable: "Unavailable", retired: "Retired" }[availability]
  const tone = availability === "ready" ? "positive" : availability === "retired" ? "neutral" : "warning"
  return <StatusBadge tone={tone}>{label}</StatusBadge>
}

/**
 * The integration's resources with each device part right after its device (ADR-036). A part whose device isn't listed
 * stays where it is, as a resource of its own.
 */
export function withParts(resources: IntegrationResource[]): { resource: IntegrationResource; part: boolean }[] {
  const ids = new Set(resources.map(resource => resource.id))
  const parts = new Map<string, IntegrationResource[]>()
  for (const resource of resources) {
    if (resource.partOf !== undefined && ids.has(resource.partOf)) parts.set(resource.partOf, [...parts.get(resource.partOf) ?? [], resource])
  }
  return resources.filter(resource => resource.partOf === undefined || !ids.has(resource.partOf)).flatMap(device => [
    { resource: device, part: false },
    ...(parts.get(device.id) ?? []).map(resource => ({ resource, part: true })),
  ])
}

export const lastContact = (timestamp: string | null) => timestamp
  ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp))
  : "Never"

const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" })
/** "4 min ago" within the hour, "Today, 14:05" within the day, else the date and time. */
export function sinceContact(timestamp: string | null, now = Date.now()) {
  if (!timestamp) return "Never"
  const at = new Date(timestamp)
  const minutes = Math.floor((now - at.getTime()) / 60_000)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} min ago`
  return at.toDateString() === new Date(now).toDateString() ? `Today, ${clock.format(at)}` : lastContact(timestamp)
}

export const columnLabel = "font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase"
export const tableClasses = "border-separate border-spacing-0 border-t border-haku-divider-subtle text-left"
export const tableHeadClasses = "bg-haku-raised [&_th]:h-14 [&_th]:border-b [&_th]:border-haku-divider-subtle"
export const tableBodyClasses = "[&_td]:h-14 [&_td]:border-b [&_td]:border-haku-divider-subtle"

export function IntegrationToolbar({ label, search, onSearch, refreshing, onRefresh, filter }: {
  label: string
  search: string
  onSearch: (value: string) => void
  refreshing: boolean
  onRefresh: () => void
  filter?: ReactNode
}) {
  return <div className="mt-4 flex items-center gap-2">
    <SearchField label={label} value={search} onSearch={onSearch} className="min-w-0 flex-1 md:max-w-80" />
    {filter}
    <Button variant="outline" size="icon" loading={refreshing} onClick={onRefresh}
      aria-label={label.replace("Search", "Refresh")}><StudioIcon icon={RefreshIcon} aria-hidden /></Button>
  </div>
}

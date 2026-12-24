import { ReloadIcon as RefreshIcon, Search01Icon as SearchIcon } from "@hugeicons/core-free-icons"
import { SearchField } from "@/components/haku/search-field"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useRef, useState, type ReactNode } from "react"
import type { Integration, IntegrationResource } from "@/api/client"
import { Button } from "@/components/ui/button"
import { useProviders } from "./data"
import { StatusBadge } from "@/shell/status-badge"

type Kinded = Pick<Integration, "kind" | "extensionId">

/** "Built-in" for what comes with Haku, "Extension" for what the Owner installed. */
export function useKindLabel() {
  const providers = useProviders().data
  return ({ kind, extensionId }: Kinded) =>
    kind !== "extension" || providers?.some(provider => provider.extensionId === extensionId && provider.builtIn) ? "Built-in" : "Extension"
}

export const SourceBadge = ({ builtIn }: { builtIn: boolean }) => <StatusBadge tone={builtIn ? "neutral" : "info"}>{builtIn ? "Built-in" : "Extension"}</StatusBadge>

export const statusLabel: Record<Integration["status"], string> = {
  connecting: "Connecting",
  ready: "Connected",
  offline: "Offline",
  invalidCredentials: "Sign-in refused",
  incompatible: "Incompatible",
  disabled: "Disabled",
}

export function ConnectionStatus({ status, apiKey }: { status: Integration["status"]; /** Whether it signs in with an API key. */ apiKey?: boolean }) {
  const tone = status === "ready" ? "positive" : status === "offline" ? "warning"
    : status === "invalidCredentials" || status === "incompatible" ? "danger" : "neutral"
  return <StatusBadge tone={tone}>{apiKey && status === "invalidCredentials" ? "API key refused" : statusLabel[status]}</StatusBadge>
}

/** Connections that need the Owner come first, then the rest, by name. */
export const byUrgency = (first: Integration, second: Integration) => urgency(first) - urgency(second) || first.name.localeCompare(second.name)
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

export function resourceCount(resources: IntegrationResource[] | undefined) {
  if (!resources) return "—"
  const active = resources.filter(resource => resource.availability !== "retired")
  const disabled = active.filter(resource => !resource.enabled).length
  return `${active.length} ${active.length === 1 ? "resource" : "resources"}${disabled ? ` · ${disabled} disabled` : ""}`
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

export function IntegrationToolbar({ label, search, onSearch, refreshing, onRefresh, filter, action }: {
  label: string
  search: string
  onSearch: (value: string) => void
  refreshing: boolean
  onRefresh: () => void
  filter?: ReactNode
  action?: ReactNode
}) {
  const [showSearch, setShowSearch] = useState(Boolean(search))
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => { if (showSearch) searchInput.current?.focus() }, [showSearch])
  return <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6">
    <Button className="md:hidden" size="icon" variant="outline" aria-label={label} aria-expanded={showSearch}
      onClick={() => setShowSearch(show => !show)}><StudioIcon icon={SearchIcon} aria-hidden /></Button>
    <SearchField label={label} value={search} onSearch={onSearch} inputRef={searchInput}
      className={`order-last w-full md:order-none md:inline-flex md:w-80 ${showSearch ? "" : "hidden"}`} />
    {filter}
    <Button variant="outline" size="icon" loading={refreshing} onClick={onRefresh}
      aria-label={label.replace("Search", "Refresh")}><StudioIcon icon={RefreshIcon} aria-hidden /></Button>
    {action}
  </div>
}

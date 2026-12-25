import { Plug01Icon as PlugIcon, Search01Icon as SearchIcon } from "@hugeicons/core-free-icons"
import { useEffect, useRef, useState } from "react"
import type { Integration, IntegrationResource } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { inset } from "@/features/extensions/updates"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shell/status-badge"
import { CalendarColorMenu } from "./calendar-color"
import { useSetResourceColor, useSetResourceEnabled } from "./data"
import { columnLabel, ResourceStatus, tableBodyClasses, tableClasses, tableHeadClasses, withParts } from "./integration-state"
import { KindIcon } from "./kind-icon"
import { countKinds, resourceKinds, type ResourceKind } from "./resource-kinds"

const widgetCount = (count: number | undefined) => !count ? "—" : count === 1 ? "1 widget" : `${count} widgets`

const byLabel = new Intl.Collator()
const rowsAtOnce = 200
/** A switch's hidden checkbox is fixed to the screen, and hundreds of those make every scroll slow, so each stays in its row. */
const scrollsQuickly = "[&_input]:absolute!"

/** Sits after the rows drawn so far and asks for more before the reader gets there. */
function MoreRows({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useRef(onNear)
  useEffect(() => { near.current = onNear })
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.at(-1)!.isIntersecting) near.current() },
      { root: ref.current!.closest("[data-slot=scroll-area-viewport]"), rootMargin: "200% 0px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} aria-hidden="true" className="h-px" />
}

type ResourceRow = { resource: IntegrationResource; part: boolean }
type GroupRow = { group: ResourceKind & { count: number } }

/** Rows under a heading for each kind, a device's parts under it, and what the provider no longer has at the end. */
function grouped(visible: IntegrationResource[], kinds: Map<string, ResourceKind>, order: ResourceKind[]): (ResourceRow | GroupRow)[] {
  const gone = visible.filter(resource => resource.availability === "retired")
  const groups = [...order.map(kind => ({ kind, items: visible.filter(resource => resource.availability !== "retired" && kinds.get(resource.id)!.id === kind.id) })),
    { kind: { id: "retired", label: "Retired", icon: null }, items: gone }]
  return groups.flatMap(({ kind, items }) => items.length ? [{ group: { ...kind, count: items.length } }, ...withParts(items)] : [])
}

export function ResourceList({ integration, resources, search, kind = "", clearSearch, phone, empty }: {
  integration: Integration
  resources: IntegrationResource[]
  search: string
  /** Shows one kind only, by its id. */
  kind?: string
  clearSearch: () => void
  phone: boolean
  /** What an empty catalog says when the resources come from a setting. */
  empty?: { title: string; action: string; onAction: () => void }
}) {
  const toggle = useSetResourceEnabled(integration.id)
  const recolor = useSetResourceColor()
  const [confirming, setConfirming] = useState<IntegrationResource | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Focus returns to the switch that asked.
  const switches = useRef(new Map<string, HTMLElement>())
  const kinds = resourceKinds(resources)
  const counts = countKinds(resources)
  const picked = counts.some(item => item.id === kind) ? kind : ""
  const term = search.trim().toLowerCase()
  const visible = resources.filter(resource => (!picked || (kinds.get(resource.id)!.id === picked && resource.availability !== "retired"))
    && (!term || `${resource.label} ${resource.capabilities.join(" ")} ${kinds.get(resource.id)!.label}`.toLowerCase().includes(term)))
    .sort((first, second) => byLabel.compare(first.label, second.label))
  const all = grouped(visible, kinds, counts)
  // A catalog can be 10,000 long (HAK-561), so rows are drawn as they near the screen; search still covers them all.
  const [drawn, setDrawn] = useState(rowsAtOnce)
  const rows = typeof IntersectionObserver === "undefined" ? all : all.slice(0, drawn)
  // Under its device, a part reads by its own name: "Fan mode" rather than "Bedroom AC · Fan mode".
  const byId = new Map(resources.map(resource => [resource.id, resource]))
  const shown = ({ resource, part }: { resource: IntegrationResource; part: boolean }) => {
    const prefix = part && resource.partOf ? `${byId.get(resource.partOf)?.label} · ` : ""
    return prefix && resource.label.startsWith(prefix) ? resource.label.slice(prefix.length) : resource.label
  }
  if (!resources.filter(resource => resource.availability !== "retired").length && empty) return <EmptyState icon={<StudioIcon icon={PlugIcon} />}
    title={empty.title} action={<Button variant="outline" onClick={empty.onAction}>{empty.action}</Button>} />
  if (!resources.length) return <EmptyState icon={<StudioIcon icon={PlugIcon} />} title="No resources yet"
    description="Resources will appear when the connection reports its catalog." />
  if (!visible.length) return <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No resources match your search"
    description="Search by name or kind." action={<Button variant="outline" onClick={clearSearch}>Clear search</Button>} />

  function change(resource: IntegrationResource, enabled: boolean) {
    if (enabled) toggle.mutate({ resourceId: resource.id, enabled })
    else { toggle.reset(); setConfirming(resource); setConfirmOpen(true) }
  }
  const control = (resource: IntegrationResource) => resource.availability === "retired" ? null
    : <Switch aria-label={`Enable ${resource.label}`} checked={resource.enabled}
      disabled={toggle.isPending && toggle.variables?.resourceId === resource.id}
      ref={element => {
        if (!element) return
        switches.current.set(resource.id, element)
        return () => { switches.current.delete(resource.id) }
      }}
      onCheckedChange={enabled => change(resource, enabled)} />
  // A calendar's colour in every widget (HAK-371): a swatch beside its name opens the palette.
  const named = (row: { resource: IntegrationResource; part: boolean }) => {
    const { resource } = row
    if (!resource.color || resource.availability === "retired") return shown(row)
    return <span className="-ms-1.5 flex items-center gap-1">
      <CalendarColorMenu label={resource.label} state={{ color: resource.color, automaticColor: resource.automaticColor, colorChosen: resource.colorChosen }}
        disabled={recolor.isPending && recolor.variables?.resourceId === resource.id}
        onChange={color => recolor.mutate({ integrationId: integration.id, resourceId: resource.id, color })} />
      <span className="min-w-0">{shown(row)}</span>
    </span>
  }
  const status = (resource: IntegrationResource) => resource.enabled || resource.availability === "retired"
    ? <ResourceStatus availability={resource.availability} /> : <StatusBadge tone="neutral">Off in Haku</StatusBadge>

  return <>
    {recolor.isError && <Alert variant="error" className="mx-4 mb-3 w-auto sm:mx-6 lg:mx-10">{problemMessage(recolor.error)}</Alert>}
    {toggle.isError && !confirmOpen && <Alert variant="error" className="mx-4 mb-3 w-auto sm:mx-6 lg:mx-10">{problemMessage(toggle.error)}</Alert>}
    <Table aria-label="Resources" className={tableClasses}>
      <TableHeader className={tableHeadClasses}>
        <TableRow>
          <TableHead scope="col" className={cn("ps-4 sm:w-1/2 sm:ps-6 lg:ps-10", columnLabel)}>Name</TableHead>
          <TableHead scope="col" className={cn("hidden sm:table-cell", columnLabel)}>Used by</TableHead>
          <TableHead scope="col" className={cn("hidden md:table-cell", columnLabel)}>Status</TableHead>
          <TableHead scope="col" className={cn("pe-4 text-end sm:pe-6 lg:pe-10", columnLabel)}>Enabled</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className={`${tableBodyClasses} ${scrollsQuickly}`}>
        {rows.map(row => {
          if ("group" in row) return <TableRow key={`group:${row.group.id}`} className="hover:bg-transparent">
            <TableCell colSpan={4} className={cn("h-16! align-bottom", inset)}>
              <h3 className="flex items-center gap-3 pb-2 text-sm font-medium"><KindIcon icon={row.group.icon} />{row.group.label}
                <span className="font-mono text-xs font-normal text-haku-tertiary tabular-nums">{row.group.count}</span></h3>
            </TableCell>
          </TableRow>
          const { resource, part } = row
          return <TableRow key={resource.id} data-disabled={!resource.enabled || undefined} data-part={part || undefined} className="hover:bg-haku-raised">
            <TableCell className={cn("relative wrap-anywhere whitespace-normal", part ? "ps-16 sm:ps-[4.5rem] lg:ps-[5.5rem]" : "ps-[2.875rem] sm:ps-[3.375rem] lg:ps-[4.375rem]", !resource.enabled && "text-haku-secondary")}>
              {part && <span aria-hidden className="absolute inset-y-0 start-[3.25rem] w-px bg-haku-divider sm:start-[3.75rem] lg:start-[4.75rem]" />}
              {named(row)}
              {(!resource.enabled || resource.availability !== "ready") && <span className="my-1 block md:hidden">{status(resource)}</span>}
            </TableCell>
            <TableCell className="hidden text-haku-secondary sm:table-cell">{widgetCount(resource.publishedWidgetCount)}</TableCell>
            <TableCell className="hidden md:table-cell">{status(resource)}</TableCell>
            <TableCell className="pe-4 text-end sm:pe-6 lg:pe-10">{control(resource)}</TableCell>
          </TableRow>
        })}
      </TableBody>
    </Table>
    {rows.length < all.length && <MoreRows key={rows.length} onNear={() => setDrawn(count => count + rowsAtOnce)} />}
    {confirming && <DisableResourceDialog resource={confirming} phone={phone} open={confirmOpen} onOpenChange={setConfirmOpen}
      pending={toggle.isPending} error={toggle.error}
      onConfirm={() => toggle.mutate({ resourceId: confirming.id, enabled: false }, { onSuccess: () => setConfirmOpen(false) })}
      afterClose={() => setConfirming(null)} finalFocus={() => switches.current.get(confirming.id) ?? null} />}
  </>
}

function DisableResourceDialog({ resource, phone, open, onOpenChange, pending, error, onConfirm, afterClose, finalFocus }: {
  resource: IntegrationResource
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  pending: boolean
  error: Error | null
  onConfirm: () => void
  afterClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const title = useRef<HTMLSpanElement>(null)
  const count = resource.publishedWidgetCount ?? 0
  const cancel = <Button variant="ghost" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
  const confirm = <Button variant="destructive-outline" loading={pending} onClick={onConfirm}>Disable resource</Button>
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) afterClose() }} finalFocus={finalFocus}
    title={<span ref={title} tabIndex={-1} className="outline-none">Disable {resource.label}?</span>}
    description="It disappears from widget pickers in every Space, and its controls stop working."
    initialFocus={title}
    footer={phone ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}>
    <div className="grid gap-4">
      <p className="text-sm">{count
        ? `${widgetCount(count)} on published displays ${count === 1 ? "uses" : "use"} this resource. ${count === 1 ? "It shows" : "They show"} as unavailable until you enable it again.`
        : "No published widgets use this resource."}</p>
      {error && <Alert variant="error">{problemMessage(error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}

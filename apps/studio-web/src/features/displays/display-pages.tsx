import { pageProfile } from "@haku/contracts"
import { StackIcon as PagesIcon, ArrowsClockwiseIcon } from "@phosphor-icons/react"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { studioApi, type Configuration, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, type useDisplayConfiguration } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/shell/status-badge"
import { orderedPages } from "./page-order"

export function useDisplayPages(display: Display | undefined, current: ReturnType<typeof useDisplayConfiguration>, active: boolean) {
  const [view, setView] = useState<"published" | "draft">("published")
  const hasPublication = Boolean(display?.activeRevisionId)
  const showDraft = hasPublication && view === "draft"
  const draft = useQuery({
    queryKey: keys.draft(display?.id ?? ""),
    queryFn: ({ signal }) => studioApi.draft(display!.id, signal),
    enabled: active && showDraft,
  })
  const selected = showDraft ? draft : current
  const published = current.data?.source === "published" ? current.data.configuration : undefined

  return { hasPublication, showDraft, published, selected, setView }
}

export function DisplayPages({ pages }: { pages: ReturnType<typeof useDisplayPages> }) {
  const { hasPublication, showDraft, published, selected, setView } = pages
  return (
    <section aria-labelledby="display-pages-heading" className="mt-5 overflow-hidden rounded-xl border border-haku-divider-subtle bg-card">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-haku-divider-subtle px-4 py-2.5">
        <h2 id="display-pages-heading" className="text-base font-medium">{hasPublication ? "Pages" : "Draft pages"}</h2>
        {hasPublication && <SegmentedControl size="sm" role="group" aria-label="Page version">
          <SegmentedControlItem className="text-haku-secondary hover:text-foreground" aria-pressed={!showDraft} data-pressed={!showDraft || undefined} onClick={() => setView("published")}>
            Published
          </SegmentedControlItem>
          <SegmentedControlItem className="text-haku-secondary hover:text-foreground" aria-pressed={showDraft} data-pressed={showDraft || undefined} onClick={() => setView("draft")}>
            Draft
          </SegmentedControlItem>
        </SegmentedControl>}
      </div>
      {selected.isPending ? <p role="status" className="px-4 py-5 text-sm text-haku-secondary">Loading pages…</p> :
        selected.isError ? <div className="grid gap-3 p-4">
          <Alert variant="error">{problemMessage(selected.error)}</Alert>
          <Button variant="outline" className="justify-self-start" onClick={() => void selected.refetch()}>
            <StudioIcon icon={ArrowsClockwiseIcon} />Retry pages
          </Button>
        </div> :
        <PagesOverview configuration={selected.data.configuration} published={published} isDraft={showDraft || !hasPublication} />}
    </section>
  )
}

type Page = Configuration["pages"][number]
type Orientation = Configuration["defaultOrientation"]

const orientationNames = { landscape: "Landscape", portrait: "Portrait" } as const
const headerClass = "font-mono text-xs font-normal tracking-[0.1em] text-haku-secondary uppercase"
const statusTones = { Published: "neutral", Draft: "neutral", New: "info", Edited: "warning" } as const

// Widget binding and setting order is immaterial. Array order is preserved.
function configurationValue(value: Page) {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return item
    const record = item as Record<string, unknown>
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
  })
}

function alternateLayout(configuration: Configuration, page: Page, orientation: Orientation) {
  if (!configuration.profiles[orientation]) return "Not enabled"
  const layout = page.layouts[orientation]
  if (!layout) return "No layout"
  if (!page.widgets.length) return "No widgets"
  const placedIds = new Set(layout.placements.map(placement => placement.instanceId))
  const placed = page.widgets.filter(widget => placedIds.has(widget.id)).length
  const unplaced = page.widgets.length - placed
  if (unplaced === 0) return "All placed"
  return placed === 0 ? `${unplaced} unplaced` : `${placed} placed · ${unplaced} unplaced`
}

function PagesOverview({ configuration, published, isDraft }: {
  configuration: Configuration
  published?: Configuration
  isDraft: boolean
}) {
  const primary = configuration.defaultOrientation
  const alternate = primary === "landscape" ? "portrait" : "landscape"
  const layoutHeader = `${orientationNames[alternate]} layout`
  const publishedPages = new Map(published?.pages.map(page => [page.id, page]))
  const rows = orderedPages(configuration).map((page, index) => {
    const live = publishedPages.get(page.id)
    const home = page.id === configuration.homePageId
    let status: keyof typeof statusTones = "Published"
    if (isDraft) {
      if (!published) status = "Draft"
      else if (!live) status = "New"
      else if (home !== (live.id === published.homePageId) || configurationValue(page) !== configurationValue(live)) status = "Edited"
    }
    const grid = pageProfile(configuration, page, primary)
    const layout = page.layouts[primary]
      ? grid ? `Grid · ${grid.cols} × ${grid.rows}${page.zoom === undefined ? "" : ` · ${page.zoom}%`}` : "Grid"
      : `No ${orientationNames[primary].toLowerCase()} layout`

    return {
      id: page.id,
      name: page.name,
      order: String(index + 1).padStart(2, "0"),
      layout,
      alternate: alternateLayout(configuration, page, alternate),
      home,
      status,
      widgetCount: `${page.widgets.length} ${page.widgets.length === 1 ? "widget" : "widgets"}`,
    }
  })

  if (rows.length === 0) {
    return <EmptyState icon={<StudioIcon icon={PagesIcon} />} title="No pages" description="This version has no pages to inspect." />
  }

  return <>
    <div className="hidden md:block">
      <Table aria-label="Display pages" className="table-fixed">
        <TableHeader className="bg-haku-raised">
          <TableRow className="border-haku-divider-subtle">
            <TableHead scope="col" className={`${headerClass} w-2/5 ps-4`}>Page</TableHead>
            <TableHead scope="col" className={`${headerClass} w-[27%]`}>{layoutHeader}</TableHead>
            <TableHead scope="col" className={headerClass}>Status</TableHead>
            <TableHead scope="col" className={`${headerClass} w-[17%] pe-4`}>Widgets</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(row => <TableRow key={row.id} className="border-haku-divider-subtle">
            <th scope="row" className="py-2.5 ps-4 pe-2.5 text-start font-normal"><PageName {...row} /></th>
            <TableCell className="whitespace-normal text-sm text-haku-secondary">{row.alternate}</TableCell>
            <TableCell><PageStatus {...row} /></TableCell>
            <TableCell className="pe-4 text-sm text-haku-secondary">{row.widgetCount}</TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
    </div>
    <ol role="list" aria-label="Display pages" className="divide-y divide-haku-divider-subtle md:hidden">
      {rows.map(row => <li key={row.id} className="px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <PageName {...row} />
          <PageStatus {...row} />
        </div>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-haku-secondary">
          <span><span className="font-medium">{layoutHeader}</span> · {row.alternate}</span>
          <span>{row.widgetCount}</span>
        </p>
      </li>)}
    </ol>
  </>
}

function PageName({ name, order, layout }: { name: string; order: string; layout: string }) {
  return <div className="flex min-w-0 items-baseline gap-2">
    <span className="shrink-0 font-mono text-xs tabular-nums text-haku-secondary">{order}</span>
    <div className="min-w-0">
      <div className="wrap-anywhere text-sm font-medium">{name}</div>
      <div className="text-xs text-haku-secondary">{layout}</div>
    </div>
  </div>
}

function PageStatus({ home, status }: { home: boolean; status: keyof typeof statusTones }) {
  return <div className="flex flex-wrap items-center gap-1.5">
    {home && <StatusBadge tone="positive">Home</StatusBadge>}
    <StatusBadge tone={statusTones[status]}>{status}</StatusBadge>
  </div>
}

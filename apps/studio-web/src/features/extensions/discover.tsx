import { RequestError } from "@haku/browser"
import { referenceProfile, type V1ExtensionManifest } from "@haku/contracts"
import type { WidgetManifest, WidgetRegistry } from "@haku/contracts/widgets"
import { registryOf } from "@haku/browser/widget-runtime"
import { AlertCircleIcon, GridViewIcon, LayoutTwoRowIcon, PuzzleIcon, ReloadIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { dotted, DottedGap } from "@/components/haku/dotted"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { SearchField } from "@/components/haku/search-field"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { defaultFootprint, footprintsFor, isFullPageWidget, tileEnvironment, type CatalogEntry } from "@/features/editor/catalog"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { cn } from "@/lib/utils"
import {
  extensionPath, releaseWidgets, useInstalledWidgets, useJustAdded, useRefreshDiscover, useSummaries, type CatalogItem, type CuratedStatus, type InstalledExtension, type useCatalog,
} from "./data"
import { ExtensionIcon } from "./extension-icon"
import { inset, Status } from "./updates"
import { WidgetStrip } from "./widget-strip"

type Origin = "all" | "curated" | "custom"
const origins: { value: Origin; label: string }[] = [{ value: "all", label: "All" }, { value: "curated", label: "Curated" }, { value: "custom", label: "Custom" }]

type View = "rows" | "grid"
const viewKey = "haku.studio.discoverView"
const savedView = (): View => { try { return localStorage.getItem(viewKey) === "grid" ? "grid" : "rows" } catch { return "rows" } }

/** An extension as Discover shows it: from this server once installed, else from its release on GitHub. */
export type Entry = {
  repository: string
  curated: boolean
  title: string
  version: string | null
  installed?: InstalledExtension
  manifest?: V1ExtensionManifest
  widgets?: WidgetManifest[]
  registry?: WidgetRegistry
  /** Why its release can't be shown. */
  problem?: string
}

function curatedNotice(status: CuratedStatus) {
  if (status === "stale") return { title: "Showing the saved catalog", detail: "Haku couldn’t reach the catalog just now. Installed extensions keep working, and Haku tries again on its own." }
  if (status === "unavailable") return { title: "The Haku catalog is unreachable", detail: "Curated extensions will appear when GitHub answers. Installed extensions keep working, and repositories you added are still listed." }
  return null
}

/** A repository that has nothing to install isn't a mistyped address here, so it doesn't get the Add repository message. */
const releaseProblem = (error: unknown) => error instanceof RequestError && error.problem?.code === "INVALID_EXTENSION_SOURCE"
  ? "No Haku release found" : problemMessage(error)

/** Catalog items with what's known of each release, whether or not it's installed. */
export function useEntries(items: CatalogItem[], installed: InstalledExtension[] | undefined): Entry[] {
  // Until the installed list is here, nothing is read from GitHub: an installed extension needs none of it.
  const summaries = useSummaries(installed ? items.map(item => item.repository).filter(repository => !installed.some(item => item.repository === repository)) : [])
  return useMemo(() => items.map(item => {
    const own = installed?.find(entry => entry.repository === item.repository)
    if (own) return { ...item, title: own.manifest.title, version: own.activeVersion, installed: own, manifest: own.manifest }
    const summary = summaries.get(item.repository)
    if (!summary?.data) return { ...item, problem: summary?.error ? releaseProblem(summary.error) : undefined }
    const { manifest, version, widgets, capabilities } = summary.data
    return { ...item, title: manifest.title, version, manifest, widgets: releaseWidgets(widgets.map(widget => widget.package)).widgets, registry: registryOf({ capabilities }) }
  }), [items, installed, summaries])
}

const none: CatalogItem[] = []

/** Extensions › Discover (HAK-594): each extension with its widgets, as rows with a strip each or as a grid. */
export function Discover({ catalog, installed, addButton }: {
  catalog: ReturnType<typeof useCatalog>
  installed: InstalledExtension[] | undefined
  addButton: (variant?: "outline" | "jade") => ReactNode
}) {
  const [search, setSearch] = useState("")
  const [origin, setOrigin] = useState<Origin>("all")
  const [view, setView] = useState(savedView)
  const entries = useEntries(catalog.data?.items ?? none, installed)
  const refresh = useRefreshDiscover()
  const justAdded = useJustAdded()
  const [shownAdded, setShownAdded] = useState(justAdded)
  // A search or source that's still set could hide what was just added.
  if (justAdded !== shownAdded) {
    setShownAdded(justAdded)
    setSearch("")
    setOrigin("all")
  }
  function show(next: View) {
    setView(next)
    try { localStorage.setItem(viewKey, next) } catch { /* Private browsing: kept until the page closes. */ }
  }
  const notice = catalog.data && curatedNotice(catalog.data.curatedStatus)
  const term = search.trim().toLowerCase()
  const visible = entries.filter(item => (origin === "all" || item.curated === (origin === "curated"))
    && (!term || `${item.title} ${item.repository} ${item.manifest?.description ?? ""}`.toLowerCase().includes(term)))
  const added = justAdded.flatMap(repository => visible.find(item => item.repository === repository && !item.installed) ?? [])
  const rest = visible.filter(item => !added.includes(item))
  const list = view === "grid" ? <Grid entries={rest} /> : <Rows entries={rest} />
  const empty = catalog.isError ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="Couldn’t load extensions" description={problemMessage(catalog.error)}
    action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
    : catalog.data && !entries.length ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="No extensions to browse"
      description="Add a public GitHub repository that publishes Haku extensions." action={addButton("jade")} />
    : catalog.data && !visible.length ? <EmptyState icon={<StudioIcon icon={Search01Icon} />} title="No extensions match"
      description="Check the spelling, or add the repository that publishes it." action={addButton()} /> : null
  return <div className="flex min-h-full flex-col">
    <PageHeader title="Discover">
      {entries.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2">
        <SearchField label="Search extensions" value={search} onSearch={setSearch} className="w-full md:w-80" />
        <ChoiceSegments aria-label="Source" value={origin} onChange={setOrigin} options={origins} />
        <div className="flex items-center gap-2 max-md:contents md:ms-auto">
          <ChoiceSegments aria-label="View" className="max-md:ms-auto" value={view} onChange={show} options={[
            { value: "rows", title: "Rows", label: <StudioIcon icon={LayoutTwoRowIcon} aria-label="Rows" /> },
            { value: "grid", title: "Grid", label: <StudioIcon icon={GridViewIcon} aria-label="Grid" /> },
          ]} />
          <Button variant="outline" size="icon" loading={refresh.isPending} disabled={!installed} aria-label="Refresh extensions"
            onClick={() => installed && refresh.mutate(installed)}><StudioIcon icon={ReloadIcon} aria-hidden /></Button>
          {addButton()}
        </div>
      </div>}
      {refresh.isError && <Alert variant="error" className="mt-4"><StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>Couldn’t refresh extensions</AlertTitle><AlertDescription>{problemMessage(refresh.error)}</AlertDescription>
      </Alert>}
      {notice && <Alert variant="warning" className="mt-4"><StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>{notice.title}</AlertTitle><AlertDescription>{notice.detail}</AlertDescription>
      </Alert>}
    </PageHeader>
    {catalog.isPending ? <p role="status" className={cn("flex items-center gap-2 py-6", inset)}><Spinner />Loading extensions…</p>
      : empty ? <div className={cn("border-t border-haku-divider-subtle py-6", inset)}>{empty}</div>
      : !added.length ? list : <>
        <Band title="Just added" />
        <Rows label="Just added" entries={added} added />
        {rest.length > 0 && <>
          <DottedGap className="border-y-0" />
          <Band title="All extensions" />
          {list}
        </>}
      </>}
  </div>
}

const facts = ({ curated, manifest, version }: Entry) => [curated ? "Curated" : "Custom",
  manifest && (manifest.widgets.length ? `${manifest.widgets.length} ${manifest.widgets.length === 1 ? "widget" : "widgets"}` : "No widgets"), version].filter(Boolean).join(" · ")

const iconOf = (entry: Entry) => entry.manifest ?? { repository: entry.repository, version: "" }

/** An entry's widgets, read from this server for an installed extension. Undefined while they load. */
function useEntryWidgets(entry: Entry) {
  const own = useInstalledWidgets(entry.installed?.packageKey)
  return entry.installed ? own : entry.widgets
}

/** What stands where an extension's widgets would. */
function Previews({ entry, widgets, children }: { entry: Entry; widgets?: WidgetManifest[]; children: ReactNode }) {
  if (entry.problem) return <p className="max-w-sm place-self-center px-6 text-center text-sm text-haku-secondary">{entry.problem}</p>
  if (!widgets) return <p role="status" className="flex items-center gap-2 place-self-center text-sm text-haku-secondary"><Spinner />Loading previews…</p>
  if (!widgets.length) return <p className="place-self-center px-6 text-sm text-haku-secondary">No previews</p>
  return children
}

function Band({ title }: { title: string }) {
  return <h2 className={cn("border-t border-haku-divider-subtle bg-haku-raised py-3 text-sm font-medium", inset)}>{title}</h2>
}

function Rows({ entries, label = "Extensions", added }: { entries: Entry[]; label?: string; added?: boolean }) {
  return <ul aria-label={label} className="border-t border-haku-divider-subtle">{entries.map(entry => <Row key={entry.repository} entry={entry} added={added} />)}</ul>
}

/** An extension that was just added gets the primary Install button. */
function Row({ entry, added }: { entry: Entry; added?: boolean }) {
  const widgets = useEntryWidgets(entry)
  return <li className="grid border-b border-haku-divider-subtle md:grid-cols-[20rem_minmax(0,1fr)]">
    <div className="flex min-w-0 flex-col border-haku-divider-subtle px-4 py-6 sm:px-6 md:border-e lg:ps-10">
      <ExtensionIcon size={56} manifest={iconOf(entry)} />
      <h2 className="mt-4 text-lg leading-6 font-medium wrap-anywhere"><Link to={extensionPath(entry.repository)} className="hover:underline">{entry.title}</Link></h2>
      {entry.manifest?.description && <p className="mt-1 line-clamp-3 text-sm leading-5 text-haku-secondary">{entry.manifest.description}</p>}
      <p className="mt-3 text-xs text-haku-tertiary">{facts(entry)}</p>
      <div className="mt-5 flex min-h-9 items-center md:mt-auto md:pt-5 sm:min-h-8">
        {entry.installed ? <Status tone="positive">Installed</Status>
          : entry.manifest && <Button variant={added ? "jade" : "outline"} aria-label={`Install ${entry.title}`} render={<Link to={extensionPath(entry.repository)} state={{ install: entry.version }} />}>Install</Button>}
      </div>
    </div>
    <div className={cn("grid h-56 md:h-72", dotted)}>
      <Previews entry={entry} widgets={widgets}><WidgetStrip widgets={widgets ?? []} registry={entry.registry} className="h-full py-6 md:py-9" /></Previews>
    </div>
  </li>
}

const columns = "grid sm:grid-cols-2 xl:grid-cols-3", ruled = "border-e border-haku-divider-subtle"

/** The same cells as Displays, with lines that run to the canvas edges. */
function Grid({ entries }: { entries: Entry[] }) {
  const missing = (count: number) => (count - entries.length % count) % count
  return <div className="flex flex-1 flex-col overflow-x-clip border-t border-haku-divider-subtle">
    <ul aria-label="Extensions" className={cn("-me-px", columns)}>
      {entries.map(entry => <Cell key={entry.repository} entry={entry} />)}
      {[0, 1].map(index => <li key={index} aria-hidden className={cn("hidden border-b", ruled, index < missing(2) && "sm:block", index < missing(3) ? "xl:block" : "xl:hidden")} />)}
    </ul>
    <div aria-hidden className={cn("-me-px flex-1 max-sm:hidden", columns)}><div className={ruled} /><div className={ruled} /><div className={cn(ruled, "max-xl:hidden")} /></div>
  </div>
}

function Cell({ entry }: { entry: Entry }) {
  const widgets = useEntryWidgets(entry)
  return <li className={cn("relative isolate flex min-w-0 flex-col border-b transition-colors hover:bg-haku-raised", ruled)}>
    <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
      <ExtensionIcon size={40} manifest={iconOf(entry)} />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm leading-5"><Link to={extensionPath(entry.repository)} className="block truncate outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{entry.title}</Link></h2>
        {entry.installed ? <Status tone="positive">Installed</Status> : <span className="block truncate text-xs leading-4 text-haku-secondary">{entry.repository.split("/")[0]}</span>}
      </div>
    </div>
    <div className="grid h-60 place-items-center overflow-hidden px-4">
      <Previews entry={entry} widgets={widgets}><WidgetRegistryContext.Provider value={entry.registry}><Thumbnail widgets={widgets ?? []} /></WidgetRegistryContext.Provider></Previews>
    </div>
    <p className="line-clamp-2 min-h-10 px-4 text-sm leading-5 text-haku-secondary sm:px-6">{entry.manifest?.description}</p>
    <dl className="mt-4 grid grid-cols-3 divide-x divide-haku-divider-subtle border-t border-haku-divider-subtle">
      {[["Source", entry.curated ? "Curated" : "Custom"], ["Widgets", entry.manifest?.widgets.length ?? "—"], ["Version", entry.version ?? "—"]].map(([label, value], index) =>
        <div key={label} className={cn("min-w-0 px-4 py-3", !index && "sm:ps-6")}>
          <dt className="font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase">{label}</dt><dd className="truncate text-xs leading-5 tabular-nums">{value}</dd>
        </div>)}
    </dl>
  </li>
}

/** The first widget at its usual size, a Full Page one only when there's nothing else. */
export function Thumbnail({ widgets }: { widgets: WidgetManifest[] }) {
  const entries = widgets.map((manifest): CatalogEntry => ({ id: manifest.key, key: manifest.key, title: manifest.title, manifest }))
  const entry = entries.find(item => !isFullPageWidget(item)) ?? entries[0]
  if (!entry) return null
  if (isFullPageWidget(entry)) return <WidgetThumbnail entry={entry} scale={0.5} />
  const size = defaultFootprint(footprintsFor(entry))
  const { width, height } = tileEnvironment(referenceProfile, size.cols, size.rows)
  return <WidgetThumbnail entry={entry} footprint={size} scale={Math.min(0.95, 290 / width, 196 / height)} />
}

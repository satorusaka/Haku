import { RequestError } from "@haku/browser"
import { referenceProfile, type V1ExtensionManifest } from "@haku/contracts"
import type { V1ExtensionOrigin } from "@haku/contracts"
import type { WidgetManifest, WidgetRegistry } from "@haku/contracts/widgets"
import { registryOf } from "@haku/browser/widget-runtime"
import { Add01Icon, AlertCircleIcon, PuzzleIcon, ReloadIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { problemMessage } from "@/api/errors"
import { dotted, DottedGap } from "@/components/haku/dotted"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { defaultFootprint, footprintsFor, isFullPageWidget, tileEnvironment, type CatalogEntry } from "@/features/editor/catalog"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { cn } from "@/lib/utils"
import {
  contentsLabel, extensionPath, originLabels, releaseWidgets, useInstalledWidgets, useJustAdded, useRefreshDiscover, useReleasePreview, useSummaries, type CatalogItem, type CatalogStatus, type InstalledExtension, type useCatalog,
} from "./data"
import { CommunityOffer, WhenSeen } from "./community"
import { ExtensionIcon } from "./extension-icon"
import { InstallDialog, releaseProblem as installProblem } from "./install-dialog"
import { DiscoverToolbar, savedView, saveView, type Origin, type View } from "./discover-toolbar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { LabelBadge } from "@/shell/status-badge"
import { DiscoverListSkeleton } from "@/features/skeletons/extensions"
import { inset, Status } from "./updates"
import { WidgetStrip } from "./widget-strip"



/** An extension as Discover shows it: from this server once installed, else from its release on GitHub. */
export type Entry = {
  repository: string
  origin: V1ExtensionOrigin
  /** The catalog that has it, also when the Owner added its repository. */
  listedIn: CatalogItem["listedIn"]
  /** Who makes it and what it does, as the community catalog says. */
  author?: string | null
  description?: string | null
  title: string
  version: string | null
  installed?: InstalledExtension
  manifest?: V1ExtensionManifest
  widgets?: WidgetManifest[]
  registry?: WidgetRegistry
  /** Why its release can't be shown. */
  problem?: string
  /** Reads its release, for one that waits until it's on screen. */
  read?: (repository: string) => void
}

function catalogNotice(official: CatalogStatus, community: CatalogStatus | null) {
  if (official === "stale" || (community === "stale" && official !== "unavailable")) return { title: "Showing the saved catalog", detail: "Haku couldn’t reach the catalog just now. Installed extensions keep working, and Haku tries again on its own." }
  if (official === "unavailable") return { title: "The official catalog is unreachable", detail: "Official extensions will appear when GitHub answers. Installed extensions keep working, and repositories you added are still listed." }
  if (community === "unavailable") return { title: "The community catalog is unreachable", detail: "Community extensions will appear when GitHub answers. Installed ones keep working." }
  return null
}

/** A repository that has nothing to install isn't a mistyped address here, so it doesn't get the Add repository message. */
const releaseProblem = (error: unknown) => error instanceof RequestError && error.problem?.code === "INVALID_EXTENSION_SOURCE"
  ? "No Haku release found" : problemMessage(error)

/**
 * Catalog items with what's known of each release, whether or not it's installed. The community catalog can be long and
 * says what each extension is, so those releases are read only once they come on screen.
 */
export function useEntries(items: CatalogItem[], installed: InstalledExtension[] | undefined): Entry[] {
  // Until the installed list is here, nothing is read from GitHub: an installed extension needs none of it.
  const [seen, setSeen] = useState<string[]>([])
  const read = useCallback((repository: string) => setSeen(before => before.includes(repository) ? before : [...before, repository]), [])
  const summaries = useSummaries(installed ? items.filter(({ repository, origin }) => !installed.some(item => item.repository === repository)
    && (origin !== "community" || seen.includes(repository))).map(item => item.repository) : [])
  return useMemo(() => items.map(item => {
    const own = installed?.find(entry => entry.repository === item.repository)
    if (own) return { ...item, origin: own.testBuild ? item.origin : own.origin, title: own.manifest.title, version: own.activeVersion, installed: own, manifest: own.manifest }
    const summary = summaries.get(item.repository)
    if (!summary) return { ...item, read }
    if (!summary.data) return { ...item, problem: summary.error ? releaseProblem(summary.error) : undefined }
    const { manifest, version, widgets, capabilities } = summary.data
    return { ...item, title: manifest.title, version, manifest, widgets: releaseWidgets(widgets.map(widget => widget.package)).widgets, registry: registryOf({ capabilities }) }
  }), [items, installed, summaries, read])
}

const none: CatalogItem[] = []
const emptyOrigins: Record<V1ExtensionOrigin, string> = { official: "No official extensions", community: "No community extensions", own: "No repositories added" }

const titleId = (repository: string) => `extension-${repository}`

/** Installing from a row, without leaving Discover: the release is checked first, then its install dialog opens. */
function useInstallHere(installed: InstalledExtension[] | undefined) {
  // Every extension asked for since Discover opened, the latest last.
  const [asked, setAsked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const repository = asked.at(-1)
  const preview = useReleasePreview(repository ?? "", undefined, repository !== undefined && !installed?.some(item => item.repository === repository))
  const problem = open && !preview.isFetching && preview.error ? installProblem(preview.error, undefined) : undefined
  return {
    asked,
    checking: open && preview.isFetching && !preview.data ? repository : undefined,
    problem: problem && { repository, line: problem.line ?? problem.title },
    ask(next: string, button: HTMLButtonElement) {
      trigger.current = button
      setAsked([...asked.filter(item => item !== next), next])
      setOpen(true)
      if (next === repository && preview.isError) void preview.refetch()
    },
    dialog: preview.data && <InstallDialog key={repository} preview={preview.data} open={open} onOpenChange={setOpen}
      // The Install button is gone once it's installed.
      finalFocus={() => trigger.current?.isConnected ? trigger.current : document.getElementById(titleId(preview.data.repository))} />,
  }
}
type InstallHere = ReturnType<typeof useInstallHere>

/** Extensions › Discover (HAK-594): each extension with its widgets, as rows with a strip each or as a grid. */
export function Discover({ catalog, installed, addButton }: {
  catalog: ReturnType<typeof useCatalog>
  installed: InstalledExtension[] | undefined
  addButton: (variant?: "outline" | "jade") => ReactNode
}) {
  const [search, setSearch] = useState("")
  const [chosen, setOrigin] = useState<Origin>("all")
  const [view, setView] = useState(savedView)
  const community = catalog.data?.community
  const origin = chosen === "community" && !community?.enabled ? "all" : chosen
  const entries = useEntries(catalog.data?.items ?? none, installed)
  const refresh = useRefreshDiscover()
  const install = useInstallHere(installed)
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
    saveView(next)
  }
  const notice = catalog.data && catalogNotice(catalog.data.officialStatus, catalog.data.community.status)
  const term = search.trim().toLowerCase()
  const visible = entries.filter(item => (origin === "all" || item.origin === origin || item.listedIn === origin)
    && (!term || `${item.title} ${item.repository} ${item.author ?? ""} ${item.manifest?.description ?? item.description ?? ""}`.toLowerCase().includes(term)))
  // One that's installed from here stays where it is until Discover is left.
  const added = justAdded.flatMap(repository => visible.find(item => item.repository === repository && (!item.installed || install.asked.includes(repository))) ?? [])
  const rest = visible.filter(item => !added.includes(item))
  const list = view === "grid" ? <Grid entries={rest} install={install} /> : view === "table" ? <ExtensionTable entries={rest} install={install} /> : <Rows entries={rest} install={install} />
  const empty = catalog.isError ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="Couldn’t load extensions" description={problemMessage(catalog.error)}
    action={<Button variant="outline" onClick={() => void catalog.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
    : catalog.data && !entries.length ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title="No extensions to browse"
      description="Add a public GitHub repository that publishes Haku extensions." action={addButton("jade")} />
    : catalog.data && !visible.length && !term && origin !== "all" ? <EmptyState icon={<StudioIcon icon={PuzzleIcon} />} title={emptyOrigins[origin]}
      action={origin === "own" ? addButton() : undefined} />
    : catalog.data && !visible.length ? <EmptyState icon={<StudioIcon icon={Search01Icon} />} title="No extensions match"
      description="Check the spelling, or add the repository that publishes it." action={addButton()} /> : null
  return <div className="flex min-h-full flex-col">
    <PageHeader title="Discover">
      {(entries.length > 0 || catalog.isPending) && <DiscoverToolbar search={search} onSearch={setSearch} origin={origin} onOrigin={setOrigin} community={community?.enabled ?? false} view={view} onView={show}
        refreshing={refresh.isPending} refreshDisabled={!installed} onRefresh={() => installed && refresh.mutate(installed)} addButton={addButton()} />}
      {refresh.isError && <Alert variant="error" className="mt-4"><StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>Couldn’t refresh extensions</AlertTitle><AlertDescription>{problemMessage(refresh.error)}</AlertDescription>
      </Alert>}
      {community?.offered && <CommunityOffer />}
      {notice && <Alert variant="warning" className="mt-4"><StudioIcon icon={AlertCircleIcon} aria-hidden />
        <AlertTitle>{notice.title}</AlertTitle><AlertDescription>{notice.detail}</AlertDescription>
      </Alert>}
    </PageHeader>
    {catalog.isPending ? <DiscoverListSkeleton view={view} />
      : empty ? <div className={cn("border-t border-haku-divider-subtle py-6", inset)}>{empty}</div>
      : !added.length ? list : <>
        <Band title="Just added" />
        <Rows label="Just added" entries={added} install={install} added />
        {rest.length > 0 && <>
          <DottedGap className="border-y-0" />
          <Band title="All extensions" />
          {list}
        </>}
      </>}
    {install.dialog}
  </div>
}

const facts = ({ origin, author, manifest, version }: Entry) => [origin === "community" && author ? `By ${author}` : originLabels[origin],
  manifest && (manifest.widgets.length ? `${manifest.widgets.length} ${manifest.widgets.length === 1 ? "widget" : "widgets"}` : "No widgets"), version].filter(Boolean).join(" · ")

const describe = (entry: Entry) => entry.manifest?.description ?? entry.description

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

function Rows({ entries, install, label = "Extensions", added }: { entries: Entry[]; install: InstallHere; label?: string; added?: boolean }) {
  return <ul aria-label={label} className="border-t border-haku-divider-subtle">{entries.map(entry => <Row key={entry.repository} entry={entry} install={install} added={added} />)}</ul>
}

/** Install, or after installing from here, the next step. */
function EntryAction({ entry: { installed, manifest, repository, title }, install, added, short }: { entry: Entry; install: InstallHere; added?: boolean; short?: boolean }) {
  if (installed) return installed.manifest.runtime && install.asked.includes(repository)
    ? <Button variant="outline" aria-label="Set up connection" render={<Link to={`/integrations/new?extension=${installed.id}`} />}>{!short && <StudioIcon icon={Add01Icon} />}{short ? "Set up" : "Set up connection"}</Button> : null
  return manifest ? <Button variant={added ? "jade" : "outline"} aria-label={`Install ${title}`} loading={install.checking === repository}
    onClick={event => install.ask(repository, event.currentTarget)}>Install</Button> : null
}

/** The text column opens the extension's page. An extension that was just added gets the primary Install button. */
function Row({ entry, install, added }: { entry: Entry; install: InstallHere; added?: boolean }) {
  const widgets = useEntryWidgets(entry)
  const { repository, installed } = entry
  const problem = !installed && install.problem?.repository === repository && install.problem.line
  return <li className="relative grid border-b border-haku-divider-subtle md:grid-cols-[20rem_minmax(0,1fr)]">
    <div className="relative isolate flex min-w-0 flex-col border-haku-divider-subtle px-4 py-6 transition-colors hover:bg-haku-raised sm:px-6 md:border-e lg:ps-10">
      <div className="flex items-start justify-between gap-3"><ExtensionIcon size={56} manifest={iconOf(entry)} />{entry.origin === "community" && <LabelBadge>Community</LabelBadge>}</div>
      <h2 className="mt-4 text-lg leading-6 font-medium wrap-anywhere"><Link id={titleId(repository)} to={extensionPath(repository)}
        className="outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{entry.title}</Link></h2>
      {describe(entry) && <p className="mt-1 line-clamp-3 text-sm leading-5 text-haku-secondary">{describe(entry)}</p>}
      <p className="mt-3 text-xs text-haku-tertiary">{facts(entry)}</p>
      {problem && <p role="alert" className="mt-3 text-xs leading-4 text-destructive-foreground">{problem}</p>}
      <div className="mt-5 flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2 md:mt-auto md:pt-5 sm:min-h-8">
        {installed && <Status tone="positive">Installed</Status>}
        {/* Above the link, and still there while the button is busy, so a second click doesn't open the page. */}
        <div className="relative z-20 empty:hidden"><EntryAction entry={entry} install={install} added={added} /></div>
      </div>
    </div>
    {entry.read && <WhenSeen onSeen={() => entry.read!(repository)} />}
    <div className={cn("grid h-56 md:h-72", dotted)}>
      <Previews entry={entry} widgets={widgets}><WidgetStrip widgets={widgets ?? []} registry={entry.registry} className="h-full py-6 md:py-9" /></Previews>
    </div>
  </li>
}

/** One line each, like the Installed list (HAK-768). */
function ExtensionTable({ entries, install }: { entries: Entry[]; install: InstallHere }) {
  return <Table aria-label="Extensions" className={cn(tableClasses, "table-fixed")}>
    <TableHeader className={tableHeadClasses}>
      <TableRow>
        <TableHead scope="col" className={`ps-4 sm:ps-6 lg:ps-10 ${columnLabel}`}>Name</TableHead>
        <TableHead scope="col" className={`hidden w-36 sm:table-cell ${columnLabel}`}>Source</TableHead>
        <TableHead scope="col" className={`hidden w-52 lg:table-cell ${columnLabel}`}>Contents</TableHead>
        <TableHead scope="col" className={`hidden w-24 md:table-cell ${columnLabel}`}>Version</TableHead>
        <TableHead scope="col" className="w-28 pe-4 sm:w-52 sm:pe-6 lg:pe-10"><span className="sr-only">Actions</span></TableHead>
      </TableRow>
    </TableHeader>
    <TableBody className={`${tableBodyClasses} [&_td]:h-[4.5rem]!`}>{entries.map(entry => {
      const { repository, installed, manifest } = entry
      const problem = entry.problem ?? (!installed && install.problem?.repository === repository ? install.problem.line : undefined)
      return <TableRow key={repository} className="hover:bg-haku-raised">
        <TableCell className="relative whitespace-normal ps-4 sm:ps-6 lg:ps-10">
          {entry.read && <WhenSeen onSeen={() => entry.read!(repository)} />}
          <div className="flex items-center gap-3">
            <ExtensionIcon size={40} manifest={iconOf(entry)} />
            <div className="min-w-0">
              <Link id={titleId(repository)} className="block wrap-anywhere hover:underline" to={extensionPath(repository)}>{entry.title}</Link>
              {problem ? <p role="alert" className="text-xs leading-4 text-destructive-foreground">{problem}</p>
                : describe(entry) && <p className="truncate text-xs leading-4 text-haku-secondary">
                  {/* Phones have no Source column. */}
                  {entry.origin === "community" && <span className="sm:hidden">Community · </span>}{describe(entry)}
                </p>}
            </div>
          </div>
        </TableCell>
        <TableCell className="hidden text-haku-secondary sm:table-cell">{originLabels[entry.origin]}{entry.author && <span className="block truncate text-xs leading-4">{entry.author}</span>}</TableCell>
        <TableCell className="hidden truncate text-haku-secondary lg:table-cell">{manifest ? contentsLabel(manifest.widgets.length, Boolean(manifest.runtime)) : "—"}</TableCell>
        <TableCell className="hidden font-mono text-xs tabular-nums md:table-cell">{entry.version ?? "—"}</TableCell>
        <TableCell className="pe-4 sm:pe-6 lg:pe-10"><div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {installed && !(manifest?.runtime && install.asked.includes(repository)) && <Status tone="positive">Installed</Status>}
          <EntryAction entry={entry} install={install} />
        </div></TableCell>
      </TableRow>
    })}</TableBody>
  </Table>
}

const columns = "grid sm:grid-cols-2 xl:grid-cols-3", ruled = "border-e border-haku-divider-subtle"

/** The same cells as Displays, with lines that run to the canvas edges. */
function Grid({ entries, install }: { entries: Entry[]; install: InstallHere }) {
  const missing = (count: number) => (count - entries.length % count) % count
  return <div className="flex flex-1 flex-col overflow-x-clip border-t border-haku-divider-subtle">
    <ul aria-label="Extensions" className={cn("-me-px", columns)}>
      {entries.map(entry => <Cell key={entry.repository} entry={entry} install={install} />)}
      {[0, 1].map(index => <li key={index} aria-hidden className={cn("hidden border-b", ruled, index < missing(2) && "sm:block", index < missing(3) ? "xl:block" : "xl:hidden")} />)}
    </ul>
    <div aria-hidden className={cn("-me-px flex-1 max-sm:hidden", columns)}><div className={ruled} /><div className={ruled} /><div className={cn(ruled, "max-xl:hidden")} /></div>
  </div>
}

function Cell({ entry, install }: { entry: Entry; install: InstallHere }) {
  const widgets = useEntryWidgets(entry)
  const problem = !entry.installed && install.problem?.repository === entry.repository && install.problem.line
  return <li className={cn("relative isolate flex min-w-0 flex-col border-b transition-colors hover:bg-haku-raised", ruled)}>
    {entry.read && <WhenSeen onSeen={() => entry.read!(entry.repository)} />}
    <div className="flex items-center gap-3 px-4 pt-4 sm:px-6">
      <ExtensionIcon size={40} manifest={iconOf(entry)} />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm leading-5"><Link id={titleId(entry.repository)} to={extensionPath(entry.repository)} className="block truncate outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{entry.title}</Link></h2>
        {entry.installed ? <Status tone="positive">Installed</Status> : <span className="block truncate text-xs leading-4 text-haku-secondary">{entry.author ?? entry.repository.split("/")[0]}</span>}
      </div>
      {/* Above the link, like in Row. */}
      <div className="relative z-20 shrink-0 empty:hidden"><EntryAction entry={entry} install={install} short /></div>
    </div>
    {problem && <p role="alert" className="px-4 pt-2 text-xs leading-4 text-destructive-foreground sm:px-6">{problem}</p>}
    <div className="grid h-60 place-items-center overflow-hidden px-4">
      <Previews entry={entry} widgets={widgets}><WidgetRegistryContext.Provider value={entry.registry}><Thumbnail widgets={widgets ?? []} /></WidgetRegistryContext.Provider></Previews>
    </div>
    <p className="line-clamp-2 min-h-10 px-4 text-sm leading-5 text-haku-secondary sm:px-6">{describe(entry)}</p>
    <dl className="mt-4 grid grid-cols-3 divide-x divide-haku-divider-subtle border-t border-haku-divider-subtle">
      {[["Source", originLabels[entry.origin]], ["Widgets", entry.manifest?.widgets.length ?? "—"], ["Version", entry.version ?? "—"]].map(([label, value], index) =>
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

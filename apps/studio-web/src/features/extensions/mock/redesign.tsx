// THROWAWAY MOCK of the Extensions redesign, with fixed sample data. Not product code.
import { useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { Add01Icon, ArrowRight01Icon, ArrowUpRight01Icon, Delete02Icon, GithubIcon, MoreHorizontalIcon, PuzzleIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { registryOf } from "@haku/browser/widget-runtime"
import type { WidgetManifest } from "@haku/contracts/widgets"
import { HakuIcon } from "@haku/renderer-react"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { SearchField } from "@/components/haku/search-field"
import { DetailRow } from "@/components/haku/detail-section"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "@/features/integrations/integration-state"
import { LiveShell } from "@/features/live-shell"
import { Band } from "@/features/overview/band"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { sizeLabel } from "../data"
import { Logo } from "./logo"
import builtins from "../../../../../server/src/v1/modules/widgets/builtins.json"
import storage from "./example.metrics.storage.widget.json"
import capability from "./satorusaka.sgbus.arrivals.v1.capability.json"
import arrivals from "./satorusaka.sgbus.arrivals.widget.json"
import departures from "./satorusaka.sgbus.departures.widget.json"
import favourites from "./satorusaka.sgbus.favourites.widget.json"

const as = (value: unknown) => value as WidgetManifest
const builtin = (key: string) => as((builtins as { key: string }[]).find(item => item.key === key))
export const registry = registryOf({ capabilities: [capability] as never })

export type Block = { kind: "text" | "item" | "heading"; text: string }
export type Release = { version: string; date: string; notes: Block[]; state?: "active" | "rollback" | "newest" | "incompatible"; prerelease?: boolean }
export type Ext = {
  repository: string; title: string; description: string; icon?: string; curated: boolean; version: string; contents: string
  installed?: string; status?: [string, string]; usedBy?: string; widgets: WidgetManifest[]
}
const t = (text: string): Block => ({ kind: "text", text }), i = (text: string): Block => ({ kind: "item", text })

export const exts: Ext[] = [
  { repository: "satorusaka/haku-sample-metrics", title: "Sample storage metrics", description: "Free space on the volumes a small server on your network lists.", icon: "hard_drive",
    curated: true, version: "3.1.0", contents: "1 integration · 1 widget", installed: "3.0.0", status: ["bg-warning", "3.1.0 available"], usedBy: "Not used", widgets: [as(storage)] },
  { repository: "satorusaka/haku-sg-bus-arrivals", title: "Singapore bus arrivals", description: "Live arrival times for the bus stops near you, from LTA DataMall.", icon: "directions_bus",
    curated: false, version: "2.5.0", contents: "1 integration · 3 widgets", installed: "2.3.0", status: ["bg-warning", "2.5.0 available"], usedBy: "bus, ipad", widgets: [as(departures), as(favourites), as(arrivals)] },
  { repository: "example/haku-solar", title: "Solar and battery", description: "What your panels make, what the house uses and what’s stored.", icon: "solar_power",
    curated: false, version: "1.3.0", contents: "1 integration · 1 widget", installed: "1.3.0", status: ["bg-haku-positive", "Up to date"], usedBy: "10.1 inch display", widgets: [builtin("haku.gauge")] },
  { repository: "example/haku-school-calendar", title: "School calendar", description: "Term dates and school holidays.", icon: "school",
    curated: false, version: "2.4.1", contents: "1 widget", widgets: [builtin("haku.month")] },
]
const [metrics, bus] = exts as [Ext, Ext, ...Ext[]]
export const busReleases: Release[] = [
  { version: "2.5.0", date: "23 Dec 2026", state: "newest", notes: [t("For Haku 0.1.0, which can't install earlier versions. The widgets show and do the same as in 2.4.3.")] },
  { version: "2.4.3", date: "21 Dec 2026", notes: [i("Bus departures keeps its rows level when a stop has one service"), i("Clearer message when LTA refuses the account key")] },
  { version: "2.4.0", date: "19 Dec 2026", notes: [t("Every widget now stretches to more tile sizes."), i("Bus departures: 2×2 up to 8×8"), i("Favourite buses: 2×1 up to 8×8"), i("Pick favourite stops from a list instead of typing their codes")] },
  { version: "2.3.0", date: "18 Dec 2026", state: "active", notes: [i("Uses the household’s location to find stops near you"), i("Settings moved to the integration’s Settings tab")] },
  { version: "2.2.0", date: "16 Dec 2026", state: "rollback", notes: [] },
]
export const metricsNotes = [t("For Haku 0.1.0, which can't install earlier versions. The widget shows and does the same as in 3.0.0.")]

export const line = "border-haku-divider-subtle", pad = "px-4 sm:px-6"
export const go = (page: string) => `/extensions-mock/${page}`
export const dots = "bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px]"

function Icon({ name, big }: { name?: string; big?: boolean }) {
  useIconCatalog()
  useEffect(() => { void loadIconCatalog() }, [])
  const px = big ? 24 : 18
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-lg border border-haku-divider bg-haku-raised text-haku-secondary", big ? "size-12 rounded-xl" : "size-9")}>
    {name ? <HakuIcon name={name} width={px} height={px} /> : <StudioIcon icon={PuzzleIcon} size={px} />}
  </span>
}
export const Status = ({ tone, children }: { tone: string; children: ReactNode }) =>
  <span className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-haku-secondary"><span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone)} /><span className="truncate">{children}</span></span>
export const More = ({ label }: { label: string }) => <Button variant="outline" size="icon" aria-label={label}><StudioIcon icon={MoreHorizontalIcon} aria-hidden /></Button>

/** Release notes as plain text: paragraphs, headings and bullets, nothing else from the publisher's Markdown. */
export function Notes({ notes, className }: { notes: Block[]; className?: string }) {
  if (!notes.length) return <p className={cn("text-sm text-haku-tertiary", className)}>No release notes</p>
  return <div className={cn("grid max-w-[68ch] gap-2 text-sm leading-5", className)}>
    {notes.map((note, index) => note.kind === "item"
      ? <p key={index} className="flex gap-3"><span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-haku-tertiary" />{note.text}</p>
      : <p key={index}>{note.text}</p>)}
  </div>
}
export const GitHubLink = () => <a href="#" className="inline-flex items-center gap-1 text-sm text-haku-secondary hover:text-foreground">Read on GitHub<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-4 text-haku-tertiary" /></a>

function Fact({ label, children, mono, className }: { label: string; children: ReactNode; mono?: boolean; className?: string }) {
  return <div className={cn("-mr-px -mb-px min-w-0 border-r border-b px-4 py-4 sm:px-6", line, className)}>
    <dt className="truncate font-mono text-xs tracking-[0.1em] text-haku-secondary uppercase">{label}</dt>
    <dd className={cn("mt-1.5 text-sm wrap-anywhere", mono && "font-mono text-xs leading-5")}>{children}</dd>
  </div>
}
const Facts = ({ children, two }: { children: ReactNode; two?: boolean }) =>
  <dl className={cn("grid h-full grid-cols-2 overflow-hidden max-md:mt-4 max-md:border-t", line, two ? "xl:grid-cols-2" : "xl:grid-cols-3")}>{children}</dl>

export function Shell({ page, title, detail, children }: { page: string; title: string; detail?: boolean; children: ReactNode }) {
  return <LiveShell section="extensions" page={page} title={title} detail parent={detail ? { label: "Installed", to: go("installed") } : { label: "Extensions", to: go("discover") }}>{children}</LiveShell>
}

const cols = "grid sm:grid-cols-2 xl:grid-cols-3", ruled = "border-e border-haku-divider-subtle"
export function DiscoverGrid() {
  const missing = (count: number) => (count - exts.length % count) % count
  return <div className={cn("flex flex-1 flex-col overflow-x-clip border-t", line)}>
      <ul className={cn("-me-px", cols)}>
        {exts.map(ext => <li key={ext.repository} className={cn("group relative isolate flex min-w-0 flex-col border-b transition-colors hover:bg-haku-raised", ruled)}>
          <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
            <Logo ext={ext} size={40} />
            <div className="min-w-0 flex-1">
              <Link to={go("extension")} className="block truncate text-sm leading-5 after:absolute after:inset-0 after:z-10">{ext.title}</Link>
              {ext.installed ? <Status tone="bg-haku-positive">Installed</Status> : <span className="block truncate text-xs leading-4 text-haku-secondary">{ext.repository.split("/")[0]}</span>}
            </div>
          </div>
          <div className="grid h-60 place-items-center overflow-hidden px-4">
            <WidgetThumbnail entry={{ id: ext.widgets[0]!.key, key: ext.widgets[0]!.key, title: "", manifest: ext.widgets[0]! }} scale={0.95} />
          </div>
          <p className="line-clamp-2 min-h-10 px-4 text-sm leading-5 text-haku-secondary sm:px-6">{ext.description}</p>
          <dl className={cn("mt-4 grid grid-cols-3 divide-x divide-haku-divider-subtle border-t", line)}>
            {[["Source", ext.curated ? "Curated" : "Custom"], ["Widgets", ext.widgets.length], ["Version", ext.version]].map(([label, value], index) =>
              <div key={label} className={cn("min-w-0 px-4 py-3", !index && "sm:ps-6")}><dt className="font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase">{label}</dt><dd className="truncate text-xs leading-5 tabular-nums">{value}</dd></div>)}
          </dl>
        </li>)}
        {[0, 1].map(index => <li key={index} aria-hidden className={cn("hidden border-b", ruled, index < missing(2) && "sm:block", index < missing(3) ? "xl:block" : "xl:hidden")} />)}
      </ul>
      <div aria-hidden className={cn("-me-px flex-1 max-sm:hidden", cols)}><div className={ruled} /><div className={ruled} /><div className={cn(ruled, "max-xl:hidden")} /></div>
    </div>
}
function Discover() {
  return <Shell page="discover" title="Discover">
    <PageHeader title="Discover">
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SearchField label="Search extensions" value="" onSearch={() => {}} className="w-full md:w-80" />
        <ChoiceSegments aria-label="Source" value="all" onChange={() => {}} options={[{ value: "all", label: "All" }, { value: "curated", label: "Curated" }, { value: "custom", label: "Custom" }]} />
        <Button variant="outline" className="md:ms-auto"><StudioIcon icon={Add01Icon} />Add repository</Button>
      </div>
    </PageHeader>
    <DiscoverGrid />
  </Shell>
}

function Installed() {
  const head = (label: string, className = "") => <TableHead scope="col" className={cn(columnLabel, className)}>{label}</TableHead>
  return <Shell page="installed" title="Installed">
    <PageHeader title="Installed" />
    <Table className={tableClasses}>
      <TableHeader className={tableHeadClasses}><TableRow>
        {head("Name", "sm:w-[34%] ps-4 sm:ps-6 lg:ps-10")}{head("Version", "hidden sm:table-cell")}{head("Contents", "hidden lg:table-cell")}{head("Used by", "hidden md:table-cell")}{head("Memory", "hidden xl:table-cell")}{head("", "pe-4 sm:pe-6 lg:pe-10")}
      </TableRow></TableHeader>
      <TableBody className={cn(tableBodyClasses, "[&_td]:h-[4.5rem]!")}>
        {exts.filter(ext => ext.installed).map((ext, index) => <TableRow key={ext.repository} className="hover:bg-haku-raised">
          <TableCell className="w-full whitespace-normal ps-4 sm:w-auto sm:ps-6 lg:ps-10"><div className="flex items-center gap-3"><Logo ext={ext} size={40} />
            <div className="min-w-0"><Link to={go("extension")} className="block hover:underline">{ext.title}</Link><Status tone={ext.status![0]}>{ext.status![1]}</Status></div></div></TableCell>
          <TableCell className="hidden font-mono text-xs tabular-nums sm:table-cell">{ext.installed}</TableCell>
          <TableCell className="hidden text-haku-secondary lg:table-cell">{ext.contents}</TableCell>
          <TableCell className="hidden text-haku-secondary md:table-cell">{ext.usedBy}</TableCell>
          <TableCell className="hidden font-mono text-xs text-haku-secondary xl:table-cell">{["—", "38 MB", "24 MB"][index]}</TableCell>
          <TableCell className="pe-4 text-end sm:pe-6 lg:pe-10"><span className="flex justify-end gap-2">
            {ext.installed !== ext.version && <Button variant="outline" className="max-sm:hidden">Update</Button>}<More label={`${ext.title} actions`} /></span></TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
  </Shell>
}

const Row = ({ children, className }: { children: ReactNode; className?: string }) => <li className={cn("flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b py-3 last:border-b-0", line, pad, className)}>{children}</li>
const rows = cn("flex h-full flex-col [&>li:only-child]:flex-1 max-md:mt-4 max-md:border-t", line)

function UpdateBand({ ext, why, sections }: { ext: Ext; why: string; sections: { version: string; date: string; notes: Block[] }[] }) {
  return <section aria-label={ext.title} className={cn("grid border-b md:grid-cols-[15rem_minmax(0,1fr)]", line)}>
    <header className={cn("flex min-w-0 flex-col px-4 pt-5 sm:px-6 md:border-e md:py-6 lg:ps-10", line)}>
      <div className="flex items-center gap-3"><Icon name={ext.icon} /><Link to={go("extension")} className="min-w-0 text-sm font-medium hover:underline">{ext.title}</Link></div>
      <p className="mt-5 font-mono text-3xl tabular-nums">{ext.version}</p>
      <p className="mt-1 text-xs text-haku-secondary">You have {ext.installed}<br />{why}</p>
      <div className="mt-5 flex gap-2 md:mt-auto md:pt-6"><Button variant="jade" onClick={() => {}}>Update</Button><Button variant="ghost">Skip</Button></div>
    </header>
    <div className="min-w-0 divide-y divide-haku-divider-subtle max-md:mt-5 max-md:border-t max-md:border-haku-divider-subtle">
      {sections.map(section => <div key={section.version} className={cn("py-5 md:py-6 lg:pe-10", pad)}>
        <h3 className="mb-3 flex items-baseline gap-3 font-mono text-xs text-haku-secondary"><span className="text-foreground">{section.version}</span>{section.date}<span className="ms-auto font-sans"><GitHubLink /></span></h3>
        <Notes notes={section.notes} />
      </div>)}
    </div>
  </section>
}
function Updates() {
  return <Shell page="updates" title="Updates">
    <PageHeader title="Updates" actions={<><span className="self-center text-sm text-haku-secondary max-sm:hidden">Checked today, 3:12 am</span><Button variant="outline"><StudioIcon icon={ReloadIcon} />Check now</Button></>} />
    <div className={cn("border-t", line)}>
      <UpdateBand ext={bus} why="Adds features" sections={busReleases.slice(0, 3)} />
      <UpdateBand ext={metrics} why="Adds features" sections={[{ version: "3.1.0", date: "23 Dec 2026", notes: metricsNotes }]} />
      <Band title="Recent" detail="Last 7 days"><ul className={rows}>
        <Row><Icon name="solar_power" /><span className="min-w-0 flex-1"><span className="block text-sm">Solar and battery</span><span className="block text-xs text-haku-secondary">Updated from 1.2.4 to 1.3.0 · Today, 3:14 am</span></span><Button variant="ghost">What’s new<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button></Row>
      </ul></Band>
      <Band title="Skipped"><ul className={rows}>
        <Row><Icon name="solar_power" /><span className="min-w-0 flex-1"><span className="block text-sm">Solar and battery</span><span className="block text-xs text-haku-secondary">1.3.1</span></span><Button variant="ghost">Allow again</Button></Row>
      </ul></Band>
    </div>
  </Shell>
}

function Sources() {
  return <Shell page="sources" title="Sources">
    <PageHeader title="Sources" actions={<Button variant="outline"><StudioIcon icon={Add01Icon} />Add repository</Button>} />
    <div className={cn("border-t", line)}>
      <Band title="Haku catalog" value="1" detail="Reviewed by Haku"><Facts>
        <Fact label="Repository">satorusaka/haku-extension-catalog</Fact><Fact label="Last read">Today, 3:12 am</Fact><Fact label="Status"><Status tone="bg-haku-positive">Reachable</Status></Fact>
      </Facts></Band>
      <Band title="Your repositories" value="3" detail="Not reviewed by Haku"><ul className={rows}>
        {exts.slice(1).map(ext => <Row key={ext.repository}><Icon name={ext.icon} /><span className="min-w-0 flex-1"><Link to={go("extension")} className="block truncate text-sm hover:underline">{ext.repository}</Link><span className="block truncate text-xs text-haku-secondary">{ext.title}{ext.installed && " · Installed"}</span></span>
          <Button variant="ghost" size="icon" aria-label="Remove"><StudioIcon icon={Delete02Icon} /></Button></Row>)}
      </ul></Band>
      <Band title="GitHub account" detail="Optional"><ul className={rows}><Row className="min-h-20"><span className="min-w-0 flex-1 basis-56 text-sm text-haku-secondary">Raises GitHub’s limit of 60 checks an hour.</span><Button variant="outline"><StudioIcon icon={GithubIcon} />Connect GitHub</Button></Row></ul></Band>
    </div>
  </Shell>
}

const releaseStatus = { active: ["bg-haku-positive", "Installed"], rollback: ["bg-haku-tertiary", "Kept for rollback"], newest: ["bg-warning", "Update available"], incompatible: ["bg-warning", "Needs Haku 2"] } as const
function ReleaseAction({ release }: { release: Release }) {
  return release.state === "active" ? null : release.state === "newest" ? <Button variant="jade">Update</Button> : release.state === "rollback" ? <Button variant="outline">Roll back</Button> : <Button variant="outline">View</Button>
}
function ReleaseBands() {
  return <>{busReleases.map(release => <section key={release.version} aria-label={release.version} className={cn("grid border-b md:grid-cols-[15rem_minmax(0,1fr)]", line)}>
    <header className={cn("px-4 pt-5 sm:px-6 md:border-e md:py-6 lg:ps-10", line)}>
      <h2 className="font-mono text-lg leading-6 tabular-nums">{release.version}</h2>
      <p className="mt-1 text-xs text-haku-secondary">{release.date}</p>
      {release.state && <div className="mt-3"><Status tone={releaseStatus[release.state][0]}>{releaseStatus[release.state][1]}</Status></div>}
    </header>
    <div className={cn("flex items-start gap-6 py-5 max-md:flex-col max-md:gap-4 md:py-6 lg:pe-10", pad)}><Notes notes={release.notes} className="min-w-0 flex-1" /><span className="shrink-0 md:ms-auto"><ReleaseAction release={release} /></span></div>
  </section>)}
  <OlderRelease /></>
}
const OlderRelease = () => <Band title="Older release"><div className={cn("flex flex-wrap items-center gap-2 py-5", pad)}><input aria-label="Version" placeholder="1.0.0" className="h-9 w-40 rounded-lg border border-input bg-background px-3 text-sm" /><Button variant="outline">Check</Button></div></Band>
function ReleaseTable() {
  return <Table className={cn(tableClasses, "border-t-0")}>
    <TableHeader className={tableHeadClasses}><TableRow>
      {["Version", "Released", "What’s new", "Status", ""].map((label, index) => <TableHead key={index} className={cn(columnLabel, !index && "ps-4 sm:ps-6 lg:ps-10", (index === 1 || index === 3) && "hidden md:table-cell", index === 4 && "pe-4 sm:pe-6 lg:pe-10")}>{label}</TableHead>)}
    </TableRow></TableHeader>
    <TableBody className={cn(tableBodyClasses, "[&_td]:py-4 [&_td]:align-top")}>
      {busReleases.map(release => <TableRow key={release.version}>
        <TableCell className="ps-4 font-mono sm:ps-6 lg:ps-10">{release.version}</TableCell>
        <TableCell className="hidden text-haku-secondary md:table-cell">{release.date}</TableCell>
        <TableCell className="w-1/2 whitespace-normal"><Notes notes={release.notes} /></TableCell>
        <TableCell className="hidden md:table-cell">{release.state && <Status tone={releaseStatus[release.state][0]}>{releaseStatus[release.state][1]}</Status>}</TableCell>
        <TableCell className="pe-4 text-end sm:pe-6 lg:pe-10"><ReleaseAction release={release} /></TableCell>
      </TableRow>)}
    </TableBody>
  </Table>
}

const sizes = (widget: WidgetManifest) => [...new Set(widget.layouts.map(({ footprint }) => sizeLabel(footprint).split(" ")[0]))][0]
function Extension({ tab, table, dialog }: { tab: string; table?: boolean; dialog?: boolean }) {
  const phone = useMediaQuery("(width < 768px)")
  const [open, setOpen] = useState(Boolean(dialog))
  return <Shell page="installed" title={bus.title} detail>
    <section className={cn("grid border-b md:grid-cols-2 xl:grid-cols-[26rem_minmax(0,1fr)]", line)}>
      <div className={cn("flex min-w-0 flex-col px-4 py-6 sm:px-6 md:border-e lg:px-10 lg:py-8", line)}>
        <Icon name={bus.icon} big />
        <h1 className="mt-4 text-2xl leading-8 font-normal">{bus.title}</h1>
        <p className="mt-1 text-sm text-haku-secondary">{bus.description}</p>
        <a href="#" className="mt-3 inline-flex items-center gap-1 text-xs text-haku-secondary hover:text-foreground">{bus.repository}<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" /></a>
        <p className="mt-8 mb-2 font-mono text-4xl leading-none tabular-nums md:mt-auto md:pt-8">2.3.0</p>
        <Status tone="bg-warning">2.5.0 available</Status>
        <div className="mt-5 flex flex-wrap gap-2"><Button variant="jade" onClick={() => setOpen(true)}>Update to 2.5.0</Button><Button variant="outline"><StudioIcon icon={Add01Icon} />Add connection</Button><More label="Actions" /></div>
      </div>
      <ul aria-label="Widgets" className={cn("flex min-w-0 items-center gap-8 overflow-x-auto px-6 py-8 [scrollbar-width:none] max-md:order-first max-md:py-6 lg:px-10", dots)}>
        {bus.widgets.map((widget, index) => <li key={widget.key} className={cn("grid shrink-0 gap-3", !index && "ms-auto", index === bus.widgets.length - 1 && "me-auto")}>
          <WidgetThumbnail entry={{ id: widget.key, key: widget.key, title: widget.title, manifest: widget }} scale={phone ? 0.75 : 1} />
          <span className="text-xs text-haku-secondary"><span className="text-foreground">{widget.title}</span> · from {sizes(widget)}</span></li>)}
      </ul>
    </section>
    <Tabs value={tab} className="gap-0">
      <div className={cn("border-b px-4 sm:px-6 lg:px-[1.875rem]", line)}><TabsList variant="underline" aria-label="Extension details">
        <TabsTab value="overview">Overview</TabsTab><TabsTab value="releases">Releases</TabsTab></TabsList></div>
      <TabsPanel value="overview">
        <Band title="What’s new" detail="2.5.0 · 23 Dec 2026"><div className={cn("grid gap-3 py-5 md:py-6 lg:pe-10", pad)}><Notes notes={busReleases[0]!.notes} /><GitHubLink /></div></Band>
        <Band title="Updates" detail="Checked today, 3:12 am"><ul className={rows}>
          <Row><span className="flex-1 text-sm">Install updates</span><Button variant="outline">Default (Notify me)</Button></Row>
          <Row><span className="flex-1 text-sm">Skipped 2.4.2</span><Button variant="ghost">Allow again</Button></Row></ul></Band>
        <Band title="Access" detail="Runs in Haku’s sandbox"><Facts>
          <Fact label="Internet">datamall2.mytransport.sg</Fact><Fact label="Location">Exact</Fact><Fact label="Controls">Nothing · read-only</Fact><Fact label="Secrets">Account key, only to LTA</Fact><Fact label="Storage">Up to 4 MB</Fact><Fact label="Refreshes">Every 30 s</Fact></Facts></Band>
        <Band title="Connections" value="1" detail="38 MB RAM · 0.4% CPU"><ul className={rows}><Row><Link to="#" className="flex-1 text-sm hover:underline">Bus arrivals</Link><Status tone="bg-haku-positive">Connected</Status><span className="font-mono text-xs text-haku-secondary">38 MB · 0.4%</span></Row></ul></Band>
        <Band title="Release"><Facts><Fact label="Source">Your repository</Fact><Fact label="Released">18 Dec 2026</Fact><Fact label="Works with">Haku 0.1</Fact><Fact label="Digest" mono>sha256:9f2c…41ab</Fact><Fact label="Commit" mono>335953f</Fact><Fact label="Rollback">2.2.0 kept</Fact></Facts></Band>
      </TabsPanel>
      <TabsPanel value="releases">{table ? <ReleaseTable /> : <ReleaseBands />}</TabsPanel>
    </Tabs>
    <ResponsiveOverlay phone={phone} open={open} onOpenChange={setOpen} onOpenChangeComplete={() => {}} finalFocus={undefined} title={`Update ${bus.title} to 2.5.0?`}
      footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="jade">Update to 2.5.0</Button></>}>
      <section aria-label="What’s new" className="grid gap-5">
        {busReleases.slice(0, 3).map(item => <div key={item.version}><h3 className="mb-2 flex gap-3 font-mono text-xs text-haku-secondary"><span className="text-foreground">{item.version}</span>{item.date}</h3><Notes notes={item.notes} /></div>)}
      </section>
      <dl className={cn("-mx-6 mt-5 border-t px-2", line)}><DetailRow label="Affects">bus, ipad</DetailRow><DetailRow label="Widgets">Bus departures adds 8×8</DetailRow><DetailRow label="Access">Nothing new</DetailRow><DetailRow label="If it fails">2.3.0 stays active</DetailRow></dl>
    </ResponsiveOverlay>
  </Shell>
}

export default function RedesignMock({ page }: { page: string }) {
  return <WidgetRegistryContext.Provider value={registry}>{{
    discover: <Discover />, installed: <Installed />, updates: <Updates />, sources: <Sources />,
    extension: <Extension tab="overview" />, "extension-releases": <Extension tab="releases" />, "extension-table": <Extension tab="releases" table />, "extension-dialog": <Extension tab="overview" dialog />,
  }[page]}</WidgetRegistryContext.Provider>
}

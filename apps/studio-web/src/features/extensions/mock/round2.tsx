// THROWAWAY MOCK, round 2: hierarchy by icon, indent and rail instead of equal rows. Sample data.
import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { Add01Icon, ArrowDown01Icon, ArrowRight01Icon, ArrowUpRight01Icon, CloudIcon, Database01Icon, Delete02Icon, GithubIcon, GridViewIcon, Key01Icon, LayoutTwoRowIcon, Location01Icon, ReloadIcon, TouchInteraction01Icon } from "@hugeicons/core-free-icons"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { SearchField } from "@/components/haku/search-field"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"
import { Carousel, type Slide } from "./carousel"
import { Logo } from "./logo"
import { busReleases, DiscoverGrid, dots, exts, GitHubLink, go, line, metricsNotes, More, Notes, registry, Shell, Status, type Ext, type Release } from "./redesign"

const [metrics, bus, solar, school] = exts as [Ext, Ext, Ext, Ext]
const [departures, favourites, arrivals] = bus.widgets as [Ext["widgets"][0], Ext["widgets"][0], Ext["widgets"][0]]
const busSlides: Slide[] = [{ widget: departures, cols: 2, rows: 2 }, { widget: arrivals, cols: 4, rows: 2 }, { widget: favourites, cols: 2, rows: 2 }, { widget: departures, cols: 4, rows: 2 }, { widget: favourites, cols: 4, rows: 2 }]
const slidesOf = new Map<Ext, Slide[]>([
  [bus, busSlides], [metrics, [{ widget: metrics.widgets[0]!, cols: 2, rows: 2 }]],
  [solar, [{ widget: solar.widgets[0]!, cols: 2, rows: 2 }, { widget: solar.widgets[0]!, cols: 4, rows: 2 }]],
  [school, [{ widget: school.widgets[0]!, cols: 2, rows: 2 }]],
])
const inset = "ps-4 pe-4 sm:ps-6 sm:pe-6 lg:ps-10 lg:pe-10"
const Gutter = () => <div aria-hidden className={cn("h-6 border-y", line, dots)} />

/** The rail: an icon at the top, everything that belongs to it hanging below, indented to its title. */
function Branch({ children, last, tone = "bg-haku-tertiary", node }: { children: ReactNode; last?: boolean; tone?: string; node?: ReactNode }) {
  return <li className="relative ps-15">
    <span aria-hidden className={cn("absolute top-0 left-[21.5px] w-px bg-haku-divider", last ? "h-9" : "h-full")} />
    {node ? <span className="absolute top-3 left-1.5">{node}</span>
      : <span aria-hidden className={cn("absolute top-[29.5px] left-[17.5px] size-[9px] rounded-full ring-4 ring-background", tone)} />}
    {children}
  </li>
}
function Version({ release, last, tone, open = true, action }: { release: Release; last?: boolean; tone?: string; open?: boolean; action?: ReactNode }) {
  const [shown, setShown] = useState(open)
  const first = release.notes[0]?.text ?? "No release notes"
  return <Branch last={last} tone={tone}>
    <div className={cn("border-b py-4", line, last && "border-b-0")}>
      <div className="flex min-h-6 items-center gap-3">
        <h3 className="shrink-0 font-mono text-sm font-medium tabular-nums">{release.version}</h3>
        <span className="shrink-0 text-xs text-haku-secondary">{release.date}</span>
        {!shown && <span className="min-w-0 truncate text-sm text-haku-secondary max-sm:hidden">{first}</span>}
        <span className="ms-auto flex shrink-0 items-center gap-2">{action}
          <Button variant="ghost" size="icon" aria-label={shown ? "Hide notes" : "Show notes"} aria-expanded={shown} onClick={() => setShown(!shown)}><StudioIcon icon={ArrowDown01Icon} aria-hidden className={cn("transition-transform", shown && "rotate-180")} /></Button></span>
      </div>
      {shown && <Notes notes={release.notes} className="mt-2 pb-1" />}
    </div>
  </Branch>
}

function UpdateBlock({ ext, why, releases }: { ext: Ext; why: string; releases: Release[] }) {
  return <section aria-label={ext.title}>
    <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b bg-haku-raised py-5", line, inset)}>
      <Logo ext={ext} size={44} />
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="text-lg leading-6 font-medium"><Link to={go("r2-extension")} className="hover:underline">{ext.title}</Link></h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-haku-secondary"><span className="font-mono text-[13px] tabular-nums">{ext.installed} → <span className="text-foreground">{ext.version}</span></span><span>· {why}</span></p>
      </div>
      <div className="flex gap-2 max-sm:w-full"><Button variant="ghost">Skip</Button><Button variant="jade">Update</Button></div>
    </header>
    <ol className={cn("pt-1 pb-2", inset)}>{releases.map((release, index) => <Version key={release.version} release={release} last={index === releases.length - 1} tone={index ? undefined : "bg-warning"} />)}</ol>
  </section>
}
function Updates() {
  return <Shell page="updates" title="Updates">
    <PageHeader title="Updates" actions={<><span className="self-center text-sm text-haku-secondary max-sm:hidden">Checked today, 3:12 am</span><Button variant="outline"><StudioIcon icon={ReloadIcon} />Check now</Button></>} />
    <div className={cn("border-t", line)}>
      <UpdateBlock ext={bus} why="Adds features" releases={busReleases.slice(0, 3)} /><Gutter />
      <UpdateBlock ext={metrics} why="Adds features" releases={[{ version: "3.1.0", date: "23 Dec 2026", notes: metricsNotes }]} /><Gutter />
      <section aria-label="History" className={cn("border-b pt-6 pb-3", line, inset)}>
        <h2 className="text-sm font-medium">History</h2>
        <ul className="mt-2 divide-y divide-haku-divider-subtle">
          {[["Updated to 1.3.0", "From 1.2.4 · today, 3:14 am", "What’s new"], ["Skipped 1.3.1", "Yesterday", "Allow again"]].map(([title, detail, action]) =>
            <li key={title} className="flex min-h-14 items-center gap-4 py-2"><Logo ext={solar} size={28} /><span className="min-w-0 flex-1 text-sm">{solar.title}<span className="block text-xs text-haku-secondary">{title} · {detail}</span></span><Button variant="ghost">{action}</Button></li>)}
        </ul>
      </section>
    </div>
  </Shell>
}

function SourceBlock({ icon, title, detail, status, action, children }: { icon: ReactNode; title: string; detail: string; status?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return <section aria-label={title}>
    <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b bg-haku-raised py-5", line, inset)}>
      {icon}<div className="min-w-0 flex-1 basis-48"><h2 className="text-lg leading-6 font-medium">{title}</h2><p className="mt-0.5 text-sm text-haku-secondary">{detail}</p></div>{status}{action}
    </header>
    {children && <ul className={cn("pt-1 pb-2", inset)}>{children}</ul>}
  </section>
}
const Tile = ({ children }: { children: ReactNode }) => <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-background">{children}</span>
function SourceRow({ ext, last, removable }: { ext: Ext; last?: boolean; removable?: boolean }) {
  return <Branch last={last} node={<Logo ext={ext} size={32} ring />}><div className={cn("flex min-h-14 items-center gap-3 border-b py-2.5", line, last && "border-b-0")}>
    <span className="min-w-0 flex-1"><Link to={go("r2-extension")} className="block truncate text-sm hover:underline">{ext.title}</Link><span className="block truncate text-xs text-haku-secondary">{ext.repository}</span></span>
    {ext.installed && <Status tone="bg-haku-positive">Installed</Status>}<span className="w-14 text-end font-mono text-xs text-haku-secondary max-sm:hidden">{ext.installed ?? ext.version}</span>
    {removable && <Button variant="ghost" size="icon" aria-label={`Remove ${ext.title}`}><StudioIcon icon={Delete02Icon} /></Button>}</div></Branch>
}
function Sources() {
  return <Shell page="sources" title="Sources">
    <PageHeader title="Sources" />
    <div className={cn("border-t", line)}>
      <SourceBlock icon={<Tile><img src={mark} alt="" className="size-7" /></Tile>} title="Haku catalog" detail="Reviewed by Haku · read today, 3:12 am" status={<Status tone="bg-haku-positive">Reachable</Status>}><SourceRow ext={metrics} last /></SourceBlock><Gutter />
      <SourceBlock icon={<Tile><StudioIcon icon={GithubIcon} size={22} /></Tile>} title="Your repositories" detail="Not reviewed by Haku" action={<Button variant="outline"><StudioIcon icon={Add01Icon} />Add repository</Button>}>
        <SourceRow ext={bus} removable /><SourceRow ext={solar} removable /><SourceRow ext={school} removable last /></SourceBlock><Gutter />
      <section aria-label="GitHub account" className={cn("flex flex-wrap items-center gap-4 border-b py-5", line, inset)}><div className="min-w-0 flex-1 basis-56"><h2 className="text-sm font-medium">GitHub account</h2><p className="mt-0.5 text-xs text-haku-secondary">Optional. Raises GitHub’s limit of 60 checks an hour.</p></div><Button variant="outline">Connect GitHub</Button></section>
    </div>
  </Shell>
}

function DiscoverHeader({ view, onView }: { view?: string; onView?: (view: string) => void }) {
  return <PageHeader title="Discover"><div className="mt-4 flex flex-wrap items-center gap-2">
    <SearchField label="Search extensions" value="" onSearch={() => {}} className="w-full md:w-80" />
    <ChoiceSegments aria-label="Source" value="all" onChange={() => {}} options={[{ value: "all", label: "All" }, { value: "curated", label: "Curated" }, { value: "custom", label: "Custom" }]} />
    <div className="flex items-center gap-2 md:ms-auto">{view && <ChoiceSegments aria-label="View" value={view} onChange={onView!} options={[{ value: "rows", title: "Rows", label: <StudioIcon icon={LayoutTwoRowIcon} aria-label="Rows" /> }, { value: "grid", title: "Grid", label: <StudioIcon icon={GridViewIcon} aria-label="Grid" /> }]} />}<Button variant="outline"><StudioIcon icon={Add01Icon} />Add repository</Button></div></div></PageHeader>
}
const facts = (ext: Ext) => [ext.curated ? "Curated" : "Custom", `${ext.widgets.length} ${ext.widgets.length === 1 ? "widget" : "widgets"}`, ext.version].join(" · ")
/** A: one strip for the whole catalog, then the extensions. */
function DiscoverStrip() {
  const pick = (ext: Ext, index: number): Slide => ({ ...slidesOf.get(ext)![index]!, caption: <><span className="text-foreground">{slidesOf.get(ext)![index]!.widget.title}</span> · {ext.title}</> })
  const slides = [pick(bus, 0), pick(solar, 1), pick(school, 0), pick(bus, 1), pick(metrics, 0), pick(bus, 4), pick(solar, 0)]
  const cols = "grid sm:grid-cols-2 xl:grid-cols-3"
  return <Shell page="discover" title="Discover"><DiscoverHeader />
    <div className={cn("flex flex-1 flex-col overflow-x-clip border-t", line)}>
      <Carousel label="Widgets from the catalog" slides={slides} className={cn("h-64 border-b py-7 sm:h-80 sm:py-9", line, dots)} />
      <ul className={cn("-me-px", cols)}>{exts.map(ext => <li key={ext.repository} className={cn("relative flex min-w-0 gap-4 border-e border-b px-4 py-6 transition-colors hover:bg-haku-raised sm:px-6", line)}>
        <Logo ext={ext} size={56} /><div className="flex min-w-0 flex-1 flex-col"><h2 className="text-base leading-6 font-medium"><Link to={go("r2-extension")} className="after:absolute after:inset-0">{ext.title}</Link></h2>
          <p className="mt-1 line-clamp-2 text-sm leading-5 text-haku-secondary">{ext.description}</p>
          <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-xs text-haku-tertiary"><span className="truncate">{facts(ext)}</span>{ext.installed ? <Status tone="bg-haku-positive">Installed</Status> : <Button size="sm" variant="outline" className="relative z-10 -my-1">Install</Button>}</div></div>
      </li>)}{[0, 1].map(cell => <li key={cell} aria-hidden className={cn("hidden border-e border-b xl:block", line, dots)} />)}</ul>
    </div></Shell>
}
/** B: each extension has its own strip. */
function DiscoverViews({ start }: { start: string }) {
  const [view, setView] = useState(start)
  return <Shell page="discover" title="Discover"><DiscoverHeader view={view} onView={setView} />{view === "grid" ? <DiscoverGrid /> : <Rows />}</Shell>
}
function Rows() {
  return <ul className={cn("border-t", line)}>
    {[bus, solar, metrics, school].map(ext => <li key={ext.repository} className={cn("grid border-b md:grid-cols-[20rem_minmax(0,1fr)]", line)}>
      <div className={cn("flex min-w-0 flex-col px-4 py-6 sm:px-6 md:border-e lg:ps-10", line)}><Logo ext={ext} size={56} /><h2 className="mt-4 text-lg leading-6 font-medium"><Link to={go("r2-extension")} className="hover:underline">{ext.title}</Link></h2>
        <p className="mt-1 text-sm leading-5 text-haku-secondary">{ext.description}</p><p className="mt-3 text-xs text-haku-tertiary">{facts(ext)}</p>
        <div className="mt-5 md:mt-auto md:pt-5">{ext.installed ? <Status tone="bg-haku-positive">Installed</Status> : <Button variant="outline">Install</Button>}</div></div>
      <Carousel label={`${ext.title} widgets`} slides={slidesOf.get(ext)!} className={cn("h-56 py-8 md:h-72 md:py-12", dots)} />
    </li>)}</ul>
}

function Heading({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return <div className="flex min-h-9 items-center gap-3"><h2 className="text-lg leading-6 font-medium">{title}</h2>{detail && <span className="text-sm text-haku-secondary">{detail}</span>}{children && <span className="ms-auto">{children}</span>}</div>
}
function Access({ icon, title, detail, children }: { icon: StudioGlyph; title: string; detail: string; children?: ReactNode }) {
  return <li className={cn("flex gap-4 border-b py-4 last:border-b-0", line)}><span className="grid w-11 shrink-0 justify-center pt-0.5"><StudioIcon icon={icon} size={20} strokeWidth={1.5} className="text-haku-secondary" /></span>
    <div className="min-w-0 flex-1"><p className="text-sm font-medium">{title}</p><p className="mt-0.5 text-sm text-haku-secondary">{detail}</p>{children}</div></li>
}
const Side = ({ title, children }: { title: string; children: ReactNode }) => <section className={cn("border-b px-4 py-6 last:border-b-0 sm:px-6", line)}><h2 className="text-sm font-medium">{title}</h2>{children}</section>
const Facts = ({ facts }: { facts: [string, ReactNode][] }) => <dl className="mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5 text-sm">{facts.map(([label, value]) => <div key={label} className="contents"><dt className="text-haku-secondary">{label}</dt><dd className="min-w-0 wrap-anywhere">{value}</dd></div>)}</dl>

function Extension({ tab }: { tab: string }) {
  const main = "min-w-0 divide-y divide-haku-divider-subtle [&>section]:py-7"
  return <Shell page="installed" title={bus.title} detail>
    <section className={cn("grid border-b lg:grid-cols-[26rem_minmax(0,1fr)]", line)}>
      <div className={cn("flex min-w-0 flex-col px-4 py-6 sm:px-6 lg:border-e lg:px-10 lg:py-8", line)}>
        <div className="flex items-center gap-4"><Logo ext={bus} size={64} /><div className="min-w-0"><h1 className="text-2xl leading-7 font-normal">{bus.title}</h1><a href="#" className="mt-1 inline-flex items-center gap-1 text-xs text-haku-secondary hover:text-foreground">satorusaka<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" /></a></div></div>
        <p className="mt-5 text-sm leading-5 text-haku-secondary">{bus.description}</p>
        <p className="mt-8 flex items-baseline gap-3 font-mono tabular-nums lg:mt-auto lg:pt-8"><span className="text-3xl leading-none">2.3.0</span><span className="text-sm text-haku-secondary">→ 2.5.0 available</span></p>
        <div className="mt-5 flex flex-wrap gap-2"><Button variant="jade">Update</Button><Button variant="outline"><StudioIcon icon={Add01Icon} />Add connection</Button><More label="Actions" /></div>
      </div>
      <Carousel label="Widgets" slides={busSlides.map(slide => ({ ...slide, caption: <><span className="text-foreground">{slide.widget.title}</span> · {slide.cols}×{slide.rows}</> }))} className={cn("h-64 py-7 max-lg:order-first max-lg:border-b sm:h-80 lg:h-[22rem] lg:py-16", line, dots)} />
    </section>
    <Tabs value={tab} className="gap-0">
      <div className={cn("border-b px-4 sm:px-6 lg:px-[1.875rem]", line)}><TabsList variant="underline" aria-label="Extension details"><TabsTab value="overview">Overview</TabsTab><TabsTab value="releases">Releases</TabsTab></TabsList></div>
      <TabsPanel value="overview"><div className={cn("grid border-b lg:grid-cols-[minmax(0,1fr)_22rem]", line)}>
        <div className={cn(main, "[&>section]:px-4 sm:[&>section]:px-6 lg:border-e lg:[&>section]:ps-10", line)}>
          <section><Heading title="What’s new" detail="3 versions since yours"><Button variant="ghost">All releases<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button></Heading>
            <ol className="-ms-3 mt-1">{busReleases.slice(0, 3).map((release, index) => <Version key={release.version} release={release} last={index === 2} tone={index ? undefined : "bg-warning"} open={index === 0} />)}</ol></section>
          <section><Heading title="Access" detail="Runs in Haku’s sandbox" /><ul className="-ms-3 mt-1">
            <Access icon={CloudIcon} title="datamall2.mytransport.sg" detail="Bus arrival times, stops and routes from LTA DataMall"><p className="mt-2.5 flex items-center gap-2 text-xs text-haku-secondary"><StudioIcon icon={Key01Icon} size={14} />Gets your account key</p></Access>
            <Access icon={Location01Icon} title="Exact location" detail="Finds the bus stops near you" />
            <Access icon={Database01Icon} title="Storage" detail="Up to 4 MB on this server" />
            <Access icon={TouchInteraction01Icon} title="No control" detail="Read-only" /></ul></section>
          <section><Heading title="Connections"><Button variant="ghost">Add<StudioIcon icon={Add01Icon} aria-hidden /></Button></Heading><div className="mt-2 flex min-h-12 items-center gap-3"><Link to="#" className="flex-1 text-sm font-medium hover:underline">Bus arrivals</Link><Status tone="bg-haku-positive">Connected</Status><span className="font-mono text-xs text-haku-secondary">38 MB · 0.4%</span></div></section>
        </div>
        <aside className="max-lg:border-t max-lg:border-haku-divider-subtle"><Side title="Updates"><div className="mt-3 flex items-center justify-between gap-3 text-sm"><span className="text-haku-secondary">Install</span><Button variant="outline">Default (Notify me)</Button></div><p className="mt-3 text-xs text-haku-secondary">Checked today, 3:12 am</p></Side>
          <Side title="Used on"><ul className="mt-3 grid gap-2.5 text-sm"><li>bus</li><li>ipad</li></ul></Side>
          <Side title="Installed release"><Facts facts={[["Version", "2.3.0"], ["Released", "18 Dec 2026"], ["Source", "Your repository"], ["Works with", "Haku 0.1"], ["Rollback", "2.2.0 kept"], ["Digest", <span key="d" className="font-mono text-xs">9f2c…41ab</span>], ["Commit", <span key="c" className="font-mono text-xs">335953f</span>]]} /></Side></aside>
      </div></TabsPanel>
      <TabsPanel value="releases">
        {([["Newer than yours", busReleases.slice(0, 3)], ["Installed", busReleases.slice(3, 4)], ["Older", busReleases.slice(4)]] as [string, Release[]][]).map(([title, releases], group) => <section key={title} className={cn("border-b pt-6 pb-2", line, inset)}>
          <Heading title={title}>{!group && <Button variant="jade">Update to 2.5.0</Button>}</Heading>
          <ol className="-ms-3">{releases.map((release, index) => <Version key={release.version} release={release} last={index === releases.length - 1} open={group < 2} tone={!group && !index ? "bg-warning" : group === 1 ? "bg-haku-positive" : undefined}
            action={group === 2 ? <Button variant="outline">Roll back</Button> : index ? <Button variant="ghost">View</Button> : <GitHubLink />} />)}</ol></section>)}
        <div className={cn("flex flex-wrap items-center gap-2 border-b py-5 text-sm text-haku-secondary", line, inset)}><span className="me-2">Older release</span><input aria-label="Version" placeholder="1.0.0" className="h-9 w-32 rounded-lg border border-input bg-background px-3 text-sm" /><Button variant="outline">Check</Button></div>
      </TabsPanel>
    </Tabs>
  </Shell>
}
export default function Round2({ page }: { page: string }) {
  return <WidgetRegistryContext.Provider value={registry}>{{
    "r2-discover-a": <DiscoverStrip />, "r2-discover-b": <DiscoverViews start="rows" />, "r2-discover-grid": <DiscoverViews start="grid" />, "r2-updates": <Updates />, "r2-sources": <Sources />,
    "r2-extension": <Extension tab="overview" />, "r2-releases": <Extension tab="releases" />,
  }[page]}</WidgetRegistryContext.Provider>
}

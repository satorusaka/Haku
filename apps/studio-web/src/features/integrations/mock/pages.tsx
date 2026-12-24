// THROWAWAY MOCK of the Integrations redesign: /integrations-mock/<page>.
import { useState, type ReactNode } from "react"
import { Link, useParams } from "react-router"
import { Add01Icon, AlertCircleIcon, ArrowDown01Icon, ArrowRight01Icon, ArrowUpRight01Icon, CodeIcon, Delete02Icon, FilterIcon, ReloadIcon, TouchInteraction01Icon } from "@hugeicons/core-free-icons"
import { HakuIcon } from "@haku/renderer-react"
import { referenceProfile } from "@haku/contracts"
import { ActionMenu } from "@/components/haku/action-menu"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { SearchField } from "@/components/haku/search-field"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MenuItem } from "@/components/ui/menu"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { defaultFootprint, footprintsFor, tileEnvironment, type CatalogEntry } from "@/features/editor/catalog"
import { useIconCatalog } from "@/features/editor/settings/icon-catalog"
import { WidgetRegistryContext } from "@/features/editor/registry"
import { WidgetThumbnail } from "@/features/editor/widget-picker"
import { AccessList } from "@/features/extensions/access-list"
import { dotted, inset } from "@/features/extensions/updates"
import { WidgetStrip } from "@/features/extensions/widget-strip"
import { groups, LiveShell } from "@/features/live-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { cn } from "@/lib/utils"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "../integration-state"
import { catalog, connections, kinds, Logo, manifests, providerOf, providers, registry, resources, type Connection, type Provider, type Tone } from "./sample"

const line = "border-haku-divider-subtle"
const at = (page: string) => `/integrations-mock/${page}`
const dots: Record<Tone, string> = { positive: "bg-haku-positive", warning: "bg-warning", neutral: "bg-haku-tertiary", danger: "bg-destructive" }
const words: Record<Tone, string> = { positive: "text-haku-secondary", warning: "text-warning-foreground", neutral: "text-haku-secondary", danger: "text-destructive-foreground" }
const State = ({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) => <span className={cn("inline-flex max-w-full items-center gap-1.5 text-xs leading-4", words[tone], className)}>
  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dots[tone])} /><span className="truncate">{children}</span></span>
const Symbol = ({ name, size = 18, className }: { name: string; size?: number; className?: string }) => { useIconCatalog(); return <HakuIcon name={name} width={size} height={size} className={cn("shrink-0 text-haku-secondary", className)} /> }

function Shell({ page, title, list, children }: { page: "connected" | "add" | string; title: string; list?: boolean; children: ReactNode }) {
  const nav = list ? groups.map(group => ({ ...group, items: group.items.map(item => item.id !== "integrations" ? item : { ...item, children: [
    { id: "integrations/connected", label: "All", to: at("connected") },
    ...connections.map(({ id, name }) => ({ id: `integrations/${id}`, label: name, to: at(id) })),
    { id: "integrations/add", label: "Add integration", to: at("add") },
  ] }) })) : undefined
  return <LiveShell section="integrations" page={page} title={title} detail navGroups={nav} extraCounts={{ "integrations/connected": connections.length, displays: 4, spaces: 1, people: 2, "extensions/installed": 1 }}
    parent={page === "connected" && title !== "Connected" ? { label: "Connected", to: at("connected") } : { label: "Integrations", to: at("connected") }}>{children}</LiveShell>
}

export default function IntegrationsMock() {
  const { page = "connected" } = useParams()
  if (page === "connected" || page === "connected-sidebar") return <Connected list={page.endsWith("sidebar")} />
  if (page === "add" || page === "connect") return <Add connect={page === "connect"} />
  const [id, tab = "overview"] = page.split("-")
  return <Detail key={page} connection={connections.find(item => item.id === id) ?? connections[3]!} tab={tab} />
}

/* Connected */
function Connected({ list }: { list: boolean }) {
  const [search, setSearch] = useState("")
  const shown = connections.filter(item => `${item.name} ${providerOf(item.provider).title}`.toLowerCase().includes(search.toLowerCase()))
  return <Shell page="connected" title="Connected" list={list}>
    <PageHeader title="Connected" actions={<Button variant="jade" render={<Link to={at("add")} />}><StudioIcon icon={Add01Icon} />Add integration</Button>}>
      <div className="mt-4 flex items-center gap-2">
        <SearchField label="Search integrations" value={search} onSearch={setSearch} className="min-w-0 flex-1 md:max-w-80" />
        <Button variant="outline" size="icon" aria-label="Filter by status"><StudioIcon icon={FilterIcon} aria-hidden /></Button>
        <Button variant="outline" size="icon" aria-label="Refresh integrations"><StudioIcon icon={ReloadIcon} aria-hidden /></Button>
      </div>
    </PageHeader>
    <Table aria-label="Integrations" className={tableClasses}>
      <TableHeader className={tableHeadClasses}><TableRow>
        <TableHead className={cn("ps-4 sm:w-[34%] sm:ps-6 lg:ps-10", columnLabel)}>Name</TableHead>
        <TableHead className={cn("hidden md:table-cell", columnLabel)}>Resources</TableHead>
        <TableHead className={cn("hidden lg:table-cell", columnLabel)}>Used by</TableHead>
        <TableHead className={cn("hidden xl:table-cell", columnLabel)}>Last contact</TableHead>
        <TableHead className="pe-4 sm:pe-6 lg:pe-10"><span className="sr-only">Actions</span></TableHead>
      </TableRow></TableHeader>
      <TableBody className={cn(tableBodyClasses, "[&_td]:h-[4.5rem]!")}>{shown.map(item => {
        const provider = providerOf(item.provider)
        return <TableRow key={item.id} className="hover:bg-haku-raised">
          <TableCell className="w-full whitespace-normal ps-4 sm:w-auto sm:ps-6 lg:ps-10"><div className="flex items-center gap-3">
            <Logo provider={provider} />
            <div className="min-w-0"><p><Link to={at(item.id)} className="hover:underline">{item.name}</Link>{item.name !== provider.title && <span className="text-haku-tertiary"> · {provider.title}</span>}</p>
              <State tone={item.tone}>{item.status}</State></div>
          </div></TableCell>
          <TableCell className="hidden md:table-cell"><span className="font-mono text-xs tabular-nums">{item.count}</span><span className="block text-xs text-haku-secondary">{item.brings}</span></TableCell>
          <TableCell className="hidden max-w-56 truncate text-haku-secondary lg:table-cell">{item.usedBy.join(", ") || "Not used"}</TableCell>
          <TableCell className="hidden text-haku-secondary tabular-nums xl:table-cell">{item.contact}</TableCell>
          <TableCell className="pe-4 sm:pe-6 lg:pe-10"><div className="flex justify-end gap-2">
            {item.fix && <Button variant="outline" className="max-sm:hidden">{item.fix}</Button>}
            <ActionMenu label={`Actions for ${item.name}`}><MenuItem>Reconnect</MenuItem></ActionMenu>
          </div></TableCell>
        </TableRow>
      })}</TableBody>
    </Table>
  </Shell>
}

/* Add integration */
const columns = "grid sm:grid-cols-2 xl:grid-cols-3", ruled = cn("border-e", line)
function Add({ connect }: { connect: boolean }) {
  const [search, setSearch] = useState("")
  const [origin, setOrigin] = useState<"all" | "ready" | "catalog">("all")
  const match = (item: Provider) => `${item.title} ${item.description} ${item.brings}`.toLowerCase().includes(search.toLowerCase())
  return <Shell page="add" title="Add integration">
    <PageHeader title="Add integration">
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SearchField label="Search integrations" value={search} onSearch={setSearch} className="w-full md:w-80" />
        <ChoiceSegments aria-label="Show" value={origin} onChange={setOrigin} options={[{ value: "all", label: "All" }, { value: "ready", label: "Ready" }, { value: "catalog", label: "Needs install" }]} />
      </div>
    </PageHeader>
    <WidgetRegistryContext.Provider value={registry}>
      {origin !== "catalog" && <Grid items={providers.filter(match)} />}
      {origin !== "ready" && <>
        <div className={cn("flex min-h-14 items-center justify-between gap-3 border-t bg-haku-raised", line, inset)}>
          <h2 className={columnLabel}>From the catalog</h2>
          <Button variant="ghost" className="-me-2" render={<Link to="/extensions" />}>All extensions<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>
        </div>
        <Grid items={catalog.filter(match)} install />
      </>}
    </WidgetRegistryContext.Provider>
    {connect && <ConnectDialog provider={providerOf("immich")} />}
  </Shell>
}

function Grid({ items, install }: { items: Provider[]; install?: boolean }) {
  return <div className="overflow-x-clip"><ul className={cn("-me-px border-t", line, columns)}>{items.map(item => <li key={item.id} className={cn("relative isolate flex min-w-0 flex-col border-b transition-colors hover:bg-haku-raised", ruled)}>
    <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
      <Logo provider={item} />
      <div className="min-w-0 flex-1"><h3 className="truncate text-sm leading-5">{item.title}</h3>
        {item.problem ? <State tone="danger">{item.problem}</State> : item.count ? <State tone="positive">{item.count === 1 ? "Connected" : `${item.count} connected`}</State> : <span className="block truncate text-xs leading-4 text-haku-secondary">{item.from}</span>}</div>
      <Button variant="outline">{install ? "Install" : item.count ? "Add another" : "Connect"}</Button>
    </div>
    <div className="grid h-60 place-items-center overflow-hidden px-4"><Thumbnail provider={item} /></div>
    <p className="line-clamp-2 min-h-10 px-4 text-sm leading-5 text-haku-secondary sm:px-6">{item.description}</p>
    <dl className={cn("mt-4 grid grid-cols-3 divide-x divide-haku-divider-subtle border-t", line)}>
      {[["Brings in", item.brings], ["Asks for", item.needs], ["Widgets", String(item.total ?? item.widgets.length)]].map(([label, value], index) => <div key={label} className={cn("min-w-0 px-4 py-3", !index && "sm:ps-6")}>
        <dt className="truncate font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase">{label}</dt><dd className="truncate text-xs leading-5 tabular-nums">{value}</dd></div>)}
    </dl>
  </li>)}</ul></div>
}

function Thumbnail({ provider }: { provider: Provider }) {
  const manifest = provider.widgets[provider.first ?? 0]
  if (!manifest) return <span className="text-xs text-haku-tertiary">No preview</span>
  const entry: CatalogEntry = { id: manifest.key, key: manifest.key, title: manifest.title, manifest }
  const sizes = footprintsFor(entry), size = sizes.find(({ cols, rows }) => cols === 4 && rows === 2) ?? defaultFootprint(sizes)
  const { width, height } = tileEnvironment(referenceProfile, size.cols, size.rows)
  return <WidgetThumbnail entry={entry} footprint={size} scale={Math.min(0.95, 290 / width, 196 / height)} />
}

function ConnectDialog({ provider }: { provider: Provider }) {
  const phone = useMediaQuery("(width < 768px)")
  return <ResponsiveOverlay phone={phone} open onOpenChange={() => {}} onOpenChangeComplete={() => {}} finalFocus={() => null} title={<span className="flex items-center gap-3"><Logo provider={provider} />Connect {provider.title}</span>}
    footer={<><Button variant="ghost">Cancel</Button><Button variant="jade">Connect</Button></>}>
    <div className="grid gap-4">
      <Field><FieldLabel>Server address</FieldLabel><Input defaultValue="http://192.168.1.30:2283" /><FieldDescription className="flex items-center gap-1.5 text-haku-secondary"><span aria-hidden className="size-1.5 rounded-full bg-haku-positive" />Immich answered</FieldDescription></Field>
      <Field><FieldLabel className="flex w-full justify-between">API key<a href="#key" className="inline-flex items-center gap-1 font-normal text-haku-secondary hover:text-foreground">Create one<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" /></a></FieldLabel><Input type="password" defaultValue="0123456789abcdefghijkl" /></Field>
      <Field><FieldLabel>Name <span className="text-haku-secondary">(optional)</span></FieldLabel><Input placeholder="Immich" /></Field>
      <div className={cn("-mx-6 border-t px-6 pt-4", line)}><p className="text-sm font-medium">You get</p>
        <ul className="mt-2 grid gap-1.5 text-sm text-haku-secondary">{[["wallpaper", "Photo backgrounds and the Photos widget"], ["bar_chart", "Library and Months widgets"]].map(([icon, text]) => <li key={text} className="flex items-center gap-2.5"><Symbol name={icon!} />{text}</li>)}</ul></div>
    </div>
  </ResponsiveOverlay>
}

/* One integration */
function Detail({ connection, tab: first }: { connection: Connection; tab: string }) {
  const provider = providerOf(connection.provider)
  const [tab, setTab] = useState(first)
  const immich = connection.id === "immich"
  return <Shell page="connected" title={connection.name}>
    <div className="flex-1 pb-10">
      {connection.fix && <div role="alert" className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b bg-destructive/6 py-4", line, inset)}>
        <StudioIcon icon={AlertCircleIcon} aria-hidden className="size-5 shrink-0 text-destructive-foreground" />
        <div className="min-w-0 flex-1 basis-56"><p className="text-sm font-medium">{provider.title} refused the API key</p><p className="text-sm text-haku-secondary">Hallway shows its last photos until this is fixed.</p></div>
        <Button variant="jade">Replace key</Button>
      </div>}
      <section aria-label="About" className={cn("grid border-b lg:grid-cols-[26rem_minmax(0,1fr)]", line)}>
        <div className={cn("flex min-w-0 flex-col py-6 lg:border-e lg:py-8", line, inset)}>
          <div className="flex items-center gap-4"><Logo provider={provider} size={64} /><div className="min-w-0">
            <h1 className="wrap-anywhere text-2xl leading-7 font-normal">{connection.name}</h1>
            <p className="mt-1 text-xs text-haku-secondary">{connection.name === provider.title ? provider.from : `${provider.title} · ${provider.from}`}</p></div></div>
          <p className="mt-8 flex flex-wrap items-baseline gap-x-3 font-mono tabular-nums lg:mt-auto lg:pt-8"><span className="text-3xl leading-none">{connection.count}</span><span className="text-sm text-haku-secondary">resources</span></p>
          <State tone={connection.tone} className="mt-3 text-sm">{connection.status}{!connection.fix && " · heard from just now"}</State>
          <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline">Edit connection</Button><Button variant="outline"><StudioIcon icon={ReloadIcon} aria-hidden />Reconnect</Button>
            <ActionMenu label="Integration actions"><MenuItem><StudioIcon icon={Delete02Icon} />Remove</MenuItem></ActionMenu></div>
        </div>
        <div className={cn("grid h-64 max-lg:order-first max-lg:border-b sm:h-80 lg:h-[22rem]", line, dotted)}><WidgetStrip widgets={provider.widgets} registry={registry} className="h-full py-7 lg:py-14" /></div>
      </section>
      <Tabs value={tab} onValueChange={value => setTab(String(value))} className="gap-0">
        <div className={cn("border-b px-4 sm:px-6 lg:px-[1.875rem]", line)}><TabsList variant="underline" aria-label="Integration details">
          <TabsTab value="overview">Overview</TabsTab><TabsTab value="resources">Resources · {connection.count}</TabsTab><TabsTab value="settings">Settings</TabsTab>
        </TabsList></div>
        <TabsPanel value="overview"><Overview connection={connection} immich={immich} open={() => setTab("resources")} /></TabsPanel>
        <TabsPanel value="resources"><Resources /></TabsPanel>
        <TabsPanel value="settings"><Settings /></TabsPanel>
      </Tabs>
    </div>
  </Shell>
}

const Heading = ({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) => <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
  <h2 className="text-lg leading-6 font-medium">{title}</h2>{detail && <span className="text-sm text-haku-secondary">{detail}</span>}{children && <span className="ms-auto flex gap-1">{children}</span>}</div>
const Side = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <section aria-label={title} className={cn("border-b px-4 py-6 last:border-b-0 sm:px-6", line)}>
  <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-medium">{title}</h2>{action}</div>{children}</section>
const Facts = ({ rows }: { rows: [string, string, boolean?][] }) => <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5 text-sm">{rows.map(([label, value, mono]) => <div key={label} className="contents"><dt className="text-haku-secondary">{label}</dt><dd className={cn("min-w-0 wrap-anywhere", mono && "font-mono text-xs leading-5")}>{value}</dd></div>)}</dl>

function Overview({ connection, immich, open }: { connection: Connection; immich: boolean; open: () => void }) {
  const [log, setLog] = useState(immich)
  const parts = immich ? [{ id: "a", label: "Photos", icon: "photo_library", count: 1 }, { id: "b", label: "Library stats", icon: "bar_chart", count: 3 }] : kinds
  const used = immich ? [["Hallway", "Background on 2 pages, 1 widget"]] : [["Kitchen", "14 widgets on 3 pages"], ["Living room", "9 widgets on 2 pages"], ["Bedroom", "6 widgets on 1 page"]]
  const lines = immich ? [["15:31:02", "error", "401 Unauthorized from /api/server/statistics"], ["15:01:02", "error", "401 Unauthorized from /api/server/statistics"], ["09:12:40", "info", "Counted 48,213 photos"]]
    : [["15:42:10", "info", "Living room AC changed to cool"], ["14:58:03", "warn", "Hallway ceiling is unavailable"], ["11:20:44", "info", "Catalog read: 214 resources"]]
  return <div className={cn("grid border-b lg:grid-cols-[minmax(0,1fr)_22rem]", line)}>
    <div className={cn("min-w-0 divide-y divide-haku-divider-subtle lg:border-e", line)}>
      <section aria-label="Resources"><div className={cn("pt-7 pb-4", inset)}><Heading title="Resources"><Button variant="ghost" className="-me-2" onClick={open}>All resources<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button></Heading></div>
        <ul className={cn("grid grid-cols-1 overflow-hidden border-t sm:grid-cols-3", line)}>{parts.map(kind => <li key={kind.id} className={cn("-mb-px border-b sm:not-nth-[3n]:border-e", line)}>
          <button type="button" onClick={open} className="flex h-14 w-full items-center gap-3 px-4 text-start text-sm transition-colors hover:bg-haku-raised sm:px-6 sm:in-[li:nth-child(3n+1)]:lg:ps-10"><Symbol name={kind.icon} /><span className="min-w-0 flex-1 truncate">{kind.label}</span><span className="font-mono text-xs text-haku-secondary tabular-nums">{kind.count}</span></button></li>)}</ul></section>
      <section aria-label="Used on" className={cn("py-7", inset)}><Heading title="Used on" />
        <ul className="mt-1 divide-y divide-haku-divider-subtle">{used.map(([name, detail]) => <li key={name}><Link to="/displays" className="group flex min-h-13 items-center gap-3 text-sm"><span className="font-medium group-hover:underline">{name}</span><span className="ms-auto text-haku-secondary">{detail}</span><StudioIcon icon={ArrowRight01Icon} aria-hidden className="size-4 text-haku-tertiary" /></Link></li>)}</ul></section>
      <section aria-label="Access" className={cn("py-7", inset)}><Heading title="Access" detail="Runs in Haku’s sandbox" /><AccessList manifest={immich ? manifests.immich : manifests.home} /></section>
      <section aria-label="Log" className={cn("py-7", inset)}><Heading title="Log"><Button variant="ghost" className="-me-2" aria-expanded={log} onClick={() => setLog(value => !value)}>{log ? "Hide" : "Show"}<StudioIcon icon={ArrowDown01Icon} aria-hidden className={cn(log && "rotate-180")} /></Button></Heading>
        {log && <ol className="mt-3 grid gap-1.5 font-mono text-xs leading-5">{lines.map(([time, level, text]) => <li key={time} className="grid grid-cols-[4.5rem_3rem_minmax(0,1fr)]"><time className="text-haku-tertiary">{time}</time><span className={level === "error" ? "text-destructive-foreground" : level === "warn" ? "text-warning-foreground" : "text-haku-tertiary"}>{level}</span><span className="wrap-anywhere text-haku-secondary">{text}</span></li>)}</ol>}</section>
    </div>
    <aside className={cn("max-lg:border-t", line)}>
      <Side title="Connection"><Facts rows={immich ? [["Address", "http://192.168.1.30:2283", true], ["Sign-in", "API key"], ["Last contact", connection.contact], ["Added", "22 Dec 2026"]]
        : [["Address", "http://192.168.1.20:8123", true], ["Sign-in", "Signed in with Home Assistant"], ["Last contact", "Just now"], ["Added", "19 Dec 2026"]]} /></Side>
      <Side title="Device control">{immich ? <p className="text-sm text-haku-secondary">Read-only</p> : <label className="flex items-center gap-3 text-sm"><StudioIcon icon={TouchInteraction01Icon} aria-hidden className="size-4.5 text-haku-secondary" />Allowed from displays<Switch defaultChecked className="ms-auto" /></label>}</Side>
      <Side title="On this server" action={<StudioIcon icon={CodeIcon} aria-hidden className="size-4 text-haku-tertiary" />}><Facts rows={[["Running since", "Today, 08:02"], ["Memory", immich ? "31 MB" : "74 MB"], ["CPU", immich ? "0.1%" : "0.6%"], ["Requests", immich ? "212 · 2 failed" : "1,904 · none failed"]]} /></Side>
    </aside>
  </div>
}

function Resources() {
  const [search, setSearch] = useState("")
  const groupsShown = kinds.filter(kind => ["lights", "climate", "media"].includes(kind.id))
  return <>
    <div className={cn("flex flex-wrap items-center gap-2 py-4", inset)}><SearchField label="Search 214 resources" value={search} onSearch={setSearch} className="w-full md:w-80" />
      <div className="flex max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none]"><Button variant="secondary" size="sm">All</Button>{kinds.slice(0, 7).map(kind => <Button key={kind.id} variant="ghost" size="sm" className="text-haku-secondary">{kind.label.split(" ")[0]}<span className="font-mono text-xs text-haku-tertiary">{kind.count}</span></Button>)}</div></div>
    <Table aria-label="Resources" className={tableClasses}>
      <TableHeader className={tableHeadClasses}><TableRow><TableHead className={cn("ps-4 sm:w-1/2 sm:ps-6 lg:ps-10", columnLabel)}>Name</TableHead><TableHead className={cn("hidden sm:table-cell", columnLabel)}>Used by</TableHead><TableHead className={cn("hidden md:table-cell", columnLabel)}>Status</TableHead><TableHead className={cn("pe-4 text-end sm:pe-6 lg:pe-10", columnLabel)}>Enabled</TableHead></TableRow></TableHeader>
      <TableBody className={tableBodyClasses}>{groupsShown.flatMap(kind => [
        <TableRow key={kind.id} className="hover:bg-transparent"><TableCell colSpan={4} className={cn("h-16! align-bottom", inset)}><span className="flex items-center gap-3 pb-2 text-sm font-medium"><Symbol name={kind.icon} />{kind.label}<span className="font-mono text-xs font-normal text-haku-tertiary">{kind.count}</span></span></TableCell></TableRow>,
        ...resources.filter(item => item.kind === kind.id && item.label.toLowerCase().includes(search.toLowerCase())).map(item => { const off = item.status === "Off"; return <TableRow key={kind.id + item.label} className="hover:bg-haku-raised">
          <TableCell className={cn("relative whitespace-normal", item.part ? "ps-16 sm:ps-[4.5rem] lg:ps-[5.5rem]" : "ps-[2.875rem] sm:ps-[3.375rem] lg:ps-[4.375rem]", off && "text-haku-tertiary")}>{item.part && <span aria-hidden className="absolute inset-y-0 start-[3.25rem] w-px bg-haku-divider sm:start-[3.75rem] lg:start-[4.75rem]" />}{item.label}</TableCell>
          <TableCell className="hidden text-haku-secondary sm:table-cell">{item.widgets ? `${item.widgets} ${item.widgets === 1 ? "widget" : "widgets"}` : "—"}</TableCell>
          <TableCell className="hidden md:table-cell"><State tone={off ? "neutral" : item.status ? "warning" : "positive"}>{off ? "Off in Haku" : item.status ?? "Ready"}</State></TableCell>
          <TableCell className="pe-4 text-end sm:pe-6 lg:pe-10"><Switch aria-label={`Enable ${item.label}`} defaultChecked={!off} /></TableCell></TableRow> }),
      ])}</TableBody>
    </Table>
  </>
}

const Section = ({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) => <section aria-label={title} className={cn("grid border-b lg:grid-cols-[26rem_minmax(0,1fr)]", line)}>
  <header className={cn("pt-6 max-lg:pb-1 lg:border-e lg:py-6", line, inset)}><h2 className="text-sm font-medium">{title}</h2>{detail && <p className="mt-1 text-sm text-haku-secondary">{detail}</p>}</header><div className="min-w-0 divide-y divide-haku-divider-subtle">{children}</div></section>
const Row = ({ icon, label, children }: { icon?: string; label: ReactNode; children: ReactNode }) => <div className="flex min-h-14 items-center gap-3 px-4 text-sm sm:px-6 lg:pe-10">{icon && <Symbol name={icon} />}<span className="min-w-0 flex-1">{label}</span>{children}</div>
const Pick = ({ children }: { children: ReactNode }) => <span className="flex items-center gap-1 text-haku-secondary">{children}<StudioIcon icon={ArrowDown01Icon} aria-hidden className="size-4" /></span>

function Settings() {
  return <>
    <Section title="What Haku brings in" detail="From chosen areas">
      <Row icon="filter_alt" label="Bring in"><Pick>Chosen areas</Pick></Row>
      <div className="px-4 py-3 sm:px-6 lg:pe-10"><SearchField label="Add an area" value="" onSearch={() => {}} /><ul className="mt-3 flex flex-wrap gap-2">{["Kitchen", "Living room", "Bedroom", "Hallway"].map(area => <li key={area}><Button variant="outline" size="sm">{area}<span aria-hidden className="text-haku-tertiary">×</span></Button></li>)}</ul></div>
    </Section>
    <Section title="Kinds" detail="All on"><ul className="grid sm:grid-cols-2">{kinds.map(kind => <li key={kind.id} className={cn("-mb-px border-b sm:odd:border-e", line)}><Row icon={kind.icon} label={kind.label}><Switch aria-label={kind.label} defaultChecked /></Row></li>)}</ul></Section>
    <Section title="Exceptions">
      <Row icon="add_circle" label="Also bring in"><Pick>1 entity</Pick></Row><Row icon="do_not_disturb_on" label="Leave out"><Pick>None</Pick></Row>
      <Row icon="visibility_off" label="Hidden sensors"><Switch aria-label="Hidden sensors" /></Row><Row icon="build" label="Diagnostic and config sensors"><Switch aria-label="Diagnostic sensors" /></Row>
    </Section>
    <Section title="Names and calendars"><Row icon="label" label="Names"><Pick>Area · name</Pick></Row><Row icon="event_upcoming" label="Read ahead"><Pick>1 month</Pick></Row></Section>
    <Section title="Device control"><Row icon="touch_app" label="Allow from displays"><Switch aria-label="Device control" defaultChecked /></Row></Section>
    <div className={cn("sticky bottom-0 flex items-center justify-end gap-2 border-b bg-background py-3", line, inset)}><span className="me-auto text-sm text-haku-secondary">1 change</span><Button variant="outline">Discard</Button><Button variant="jade">Save</Button></div>
  </>
}

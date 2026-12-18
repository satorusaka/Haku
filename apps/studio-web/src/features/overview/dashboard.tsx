import { pageProfile, type V1OwnerOverview, type V1RuntimeSnapshot } from "@haku/contracts"
import { packagesOf, widgetResources } from "@haku/browser/v3-runtime"
import { DisplayGrid, DisplaySurface, displayFirstWeekday, registerIcons } from "@haku/renderer-react"
import "@haku/renderer-react/style.css"
import {
  Add01Icon,
  Alert02Icon,
  ArrowRight01Icon,
  LockIcon,
  Plug01Icon as PlugIcon,
  Tv02Icon as DisplayIcon,
} from "@hugeicons/core-free-icons"
import { useQueries, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { studioApi, type Display, type Integration } from "@/api/client"
import { useHousehold, useHouseholdFormats } from "@/api/queries"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HouseholdTile } from "@/features/editor/catalog"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Spinner } from "@/components/ui/spinner"
import { ConnectionStatus } from "@/features/integrations/integration-state"
import { actionLabels } from "@/features/operations/activity"
import { StatusBadge } from "@/shell/status-badge"

export type Range = V1OwnerOverview["range"]
const rangeLabels: Record<Range, string> = { "24h": "24 hours", "7d": "7 days", "30d": "30 days" }
/** Same window the server uses: a display that hasn't reported for two minutes is offline. */
export const onlineWindowMs = 2 * 60_000
export const isOnline = (display: Display) => Boolean(display.lastSeenAt && Date.now() - Date.parse(display.lastSeenAt) < onlineWindowMs)

// Series colours come from the Studio tokens, so they follow light and dark themes. The Tailwind theme is inline, so
// charts read the underlying custom properties directly.
const cta = "var(--haku-studio-primary-cta)"
const muted = "var(--haku-studio-text-tertiary)"
const gridLine = "var(--haku-studio-divider-subtle)"
const tickText = "var(--haku-studio-text-secondary)"
const series = {
  online: cta, ready: "var(--chart-1)", stale: "var(--warning)", unavailable: muted,
  publishing: cta, sharing: "var(--chart-1)", people: "var(--chart-4)", integrations: "var(--chart-3)",
  displays: "var(--chart-5)", other: muted,
}
const outcomes = [
  { key: "confirmed", label: "Confirmed", color: cta },
  { key: "different", label: "Mismatch", color: "var(--warning)" },
  { key: "unknown", label: "No reply", color: "var(--chart-4)" },
  { key: "failed", label: "Failed", color: "var(--destructive)" },
  { key: "canceled", label: "Canceled", color: muted },
] as const
const activityKeys = ["publishing", "sharing", "people", "integrations", "displays", "other"] as const
const activityLabels: Record<(typeof activityKeys)[number], string> = {
  publishing: "Publishing", sharing: "Sharing", people: "People", integrations: "Integrations", displays: "Displays", other: "Other",
}

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`
function average(values: number[]) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined }
function tick(range: Range) {
  const format = range === "24h"
    ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" })
    : new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return (value: string) => format.format(new Date(value))
}

function Panel({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <Card render={<section aria-label={title} />} className={className}>
    <header className="flex min-h-12 items-center justify-between gap-3 border-b border-haku-divider-subtle px-4 py-2">
      <h2 className="text-sm font-medium">{title}</h2>{action}
    </header>
    <div className="min-w-0 flex-1 p-4">{children}</div>
  </Card>
}

function ChartTooltip({ active, payload, label, format }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string; format?: (value: string) => string
}) {
  if (!active || !payload?.length) return null
  return <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
    {label && <p className="mb-1 text-haku-secondary">{format ? format(label) : label}</p>}
    {payload.map(item => <p key={item.name} className="flex items-center gap-2">
      <span aria-hidden className="size-2 rounded-full" style={{ background: item.color }} />{item.name}
      <span className="ms-auto ps-3 font-mono tabular-nums">{typeof item.value === "number" ? Math.round(item.value * 10) / 10 : item.value}</span>
    </p>)}
  </div>
}

/** A summary number with a small trend underneath (KPI tile). */
function Tile({ label, value, detail, trend, color, tone }: {
  label: string; value: string; detail: string; trend?: { at: string; value: number }[]; color: string; tone?: "warning"
}) {
  const gradient = `trend-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
  return <Card className="min-w-0 gap-1 p-4">
    <p className="text-xs text-haku-secondary">{label}</p>
    <p className="font-mono text-2xl tabular-nums" data-tone={tone}>{value}</p>
    <p className={tone === "warning" ? "text-xs text-warning-foreground" : "text-xs text-haku-secondary"}>{detail}</p>
    <div aria-hidden className="mt-1 h-10">
      {trend && trend.length > 1 && <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trend} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient></defs>
          <Area dataKey="value" type="monotone" stroke={color} strokeWidth={1.5} fill={`url(#${gradient})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>}
    </div>
  </Card>
}

/**
 * The Owner dashboard (Haku Flows X7, extended): a live wall of every display first, then KPI tiles, fleet health over
 * time, what needs attention, activity, command outcomes and recent changes.
 */
export function OwnerDashboard({ displays, spaceNames, integrations }: {
  displays: Display[]; spaceNames: Map<string, string>; integrations: Integration[]
}) {
  const [range, setRange] = useState<Range>("7d")
  const overview = useQuery({
    queryKey: ["overview", range], refetchInterval: 60_000,
    queryFn: ({ signal }) => studioApi.ownerOverview(range, signal),
  })
  const data = overview.data
  const samples = data?.samples ?? []
  const availability = average(samples.filter(sample => sample.displaysTotal > 0).map(sample => sample.displaysOnline / sample.displaysTotal))
  const uptime = average(samples.filter(sample => sample.integrationsTotal > 0).map(sample => sample.integrationsReady / sample.integrationsTotal))
  const commandTotal = data ? outcomes.reduce((sum, outcome) => sum + data.commands[outcome.key], 0) : 0
  const published = data?.activity.reduce((sum, day) => sum + day.publishing, 0) ?? 0
  const format = tick(range)

  return <div className="grid gap-6">
    <DisplayWall displays={displays} spaceNames={spaceNames} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SegmentedControl role="group" aria-label="Range">
        {(["24h", "7d", "30d"] as const).map(value => <SegmentedControlItem key={value} aria-pressed={range === value}
          data-pressed={range === value || undefined} className="text-haku-secondary hover:text-foreground" onClick={() => setRange(value)}>
          {value}
        </SegmentedControlItem>)}
      </SegmentedControl>
      <p className="text-xs text-haku-secondary" role="status">
        {overview.isFetching ? "Updating…" : data ? `Updated ${new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(data.generatedAt))}` : ""}
      </p>
    </div>
    {overview.isError && <Alert variant="error">{problemMessage(overview.error)}</Alert>}
    {overview.isPending ? <p role="status" className="flex items-center gap-2"><Spinner />Loading the dashboard…</p> : data && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Summary" role="group">
        <Tile label="Displays online" value={`${data.current.displaysOnline} / ${data.current.displaysTotal}`} color={series.online}
          detail={availability === undefined ? "Collecting history" : `${percent(availability)} online over ${rangeLabels[range]}`}
          trend={samples.map(sample => ({ at: sample.at, value: sample.displaysOnline }))}
          tone={data.current.displaysOnline < data.current.displaysTotal ? "warning" : undefined} />
        <Tile label="Integrations healthy" value={`${data.current.integrationsReady} / ${data.current.integrationsTotal}`} color={series.ready}
          detail={uptime === undefined ? "Collecting history" : `${percent(uptime)} uptime over ${rangeLabels[range]}`}
          trend={samples.map(sample => ({ at: sample.at, value: sample.integrationsReady }))}
          tone={data.current.integrationsReady < data.current.integrationsTotal ? "warning" : undefined} />
        <Tile label="Commands · 24 hours" value={String(commandTotal)} color={series.publishing}
          detail={commandTotal ? `${percent(data.commands.confirmed / commandTotal)} confirmed${data.commands.pending ? ` · ${data.commands.pending} in flight` : ""}` : "No controls used today"} />
        <Tile label={`Publications · ${rangeLabels[range]}`} value={String(published)} color={series.sharing}
          detail={published ? `${data.activity.filter(day => day.publishing).length} ${data.activity.filter(day => day.publishing).length === 1 ? "active day" : "active days"}` : "No publications yet"}
          trend={data.activity.map(day => ({ at: day.day, value: day.publishing }))} />
      </div>

      <div className="grid items-stretch gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Fleet health" action={<Legend items={[["Displays online", series.online], ["Live", series.ready], ["Stale", series.stale], ["No data", series.unavailable]]} />}>
          {samples.length < 2 ? <p className="grid h-56 place-items-center text-sm text-haku-secondary">
            Haku records fleet health every five minutes. The chart fills in as samples arrive.
          </p> : <div className="h-56" role="img" aria-label={`Fleet health over ${rangeLabels[range]}`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={samples} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke={gridLine} />
                <XAxis dataKey="at" tickFormatter={format} tick={{ fontSize: 11, fill: tickText }} tickLine={false} axisLine={false} minTickGap={32} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickText }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip format={format} />} />
                <Area name="Live" dataKey="resourcesReady" stackId="resources" type="monotone" stroke={series.ready} fill={series.ready} fillOpacity={0.25} isAnimationActive={false} />
                <Area name="Stale" dataKey="resourcesStale" stackId="resources" type="monotone" stroke={series.stale} fill={series.stale} fillOpacity={0.25} isAnimationActive={false} />
                <Area name="No data" dataKey="resourcesUnavailable" stackId="resources" type="monotone" stroke={series.unavailable} fill={series.unavailable} fillOpacity={0.2} isAnimationActive={false} />
                <Line name="Displays online" dataKey="displaysOnline" type="stepAfter" stroke={series.online} strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>}
        </Panel>
        <NeedsAttention displays={displays} integrations={integrations} />
      </div>

      <div className="grid items-stretch gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
        <Panel title={`Activity · ${rangeLabels[range === "24h" ? "7d" : range]}`}>
          {data.activity.length ? <div className="h-52" role="img" aria-label="Changes per day by kind">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.activity} margin={{ top: 8, right: 0, bottom: 0, left: -24 }}>
                <CartesianGrid vertical={false} stroke={gridLine} />
                <XAxis dataKey="day" tickFormatter={tick("7d")} tick={{ fontSize: 11, fill: tickText }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickText }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "var(--haku-studio-raised)" }} content={<ChartTooltip format={tick("7d")} />} />
                {activityKeys.map((key, index) => <Bar key={key} name={activityLabels[key]} dataKey={key} stackId="activity" fill={series[key]}
                  radius={index === activityKeys.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="grid h-52 place-items-center text-sm text-haku-secondary">No recorded changes in this range.</p>}
          <Legend wrap items={activityKeys.map(key => [activityLabels[key], series[key]])} />
        </Panel>
        <Panel title="Commands · 24 hours">
          <CommandDonut commands={data.commands} total={commandTotal} />
        </Panel>
        <RecentActivity />
      </div>
    </>}
  </div>
}

function Legend({ items, wrap }: { items: [string, string][]; wrap?: boolean }) {
  return <ul className={wrap ? "mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-haku-secondary"
    : "hidden flex-wrap justify-end gap-x-3 gap-y-1 text-xs text-haku-secondary sm:flex"} aria-label="Legend">
    {items.map(([label, color]) => <li key={label} className="flex items-center gap-1.5">
      <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />{label}
    </li>)}
  </ul>
}

function CommandDonut({ commands, total }: { commands: V1OwnerOverview["commands"]; total: number }) {
  const slices = outcomes.map(outcome => ({ ...outcome, value: commands[outcome.key] })).filter(slice => slice.value > 0)
  return <div className="grid items-center gap-4 sm:grid-cols-[8rem_minmax(0,1fr)] lg:grid-cols-1 2xl:grid-cols-[8rem_minmax(0,1fr)]">
    <div className="relative mx-auto size-32" role="img" aria-label={total ? `${commands.confirmed} of ${total} commands confirmed` : "No commands in 24 hours"}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={total ? slices : [{ key: "none", label: "None", value: 1, color: "var(--haku-studio-divider)" }]} dataKey="value" nameKey="label"
            innerRadius="68%" outerRadius="100%" paddingAngle={total && slices.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
            {(total ? slices : [{ key: "none", color: "var(--haku-studio-divider)" }]).map(slice => <Cell key={slice.key} fill={slice.color} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="font-mono text-xl tabular-nums">{total}</span><span className="text-[11px] text-haku-secondary">sent</span>
      </div>
    </div>
    <ul className="grid gap-1.5 text-sm">
      {outcomes.map(outcome => <li key={outcome.key} className="flex items-center gap-2">
        <span aria-hidden className="size-2 rounded-full" style={{ background: outcome.color }} />{outcome.label}
        <span className="ms-auto font-mono text-xs tabular-nums text-haku-secondary">{commands[outcome.key]}</span>
      </li>)}
      {commands.pending > 0 && <li className="text-xs text-haku-secondary">{commands.pending} still in flight</li>}
    </ul>
  </div>
}

/** What needs the Owner, worst first, each with the place to fix it. */
function NeedsAttention({ displays, integrations }: { displays: Display[]; integrations: Integration[] }) {
  const readOnly = integrations.filter(item => !item.allowDeviceControl)
  const impacts = useQueries({
    queries: readOnly.map(item => ({
      queryKey: ["integrations", item.id, "write-impact"],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrationWriteImpact(item.id, signal),
    })),
  })
  const items = [
    ...integrations.filter(item => item.enabled && item.status !== "ready" && item.status !== "connecting").map(item => ({
      key: `integration-${item.id}`, icon: PlugIcon, tone: "danger" as const, title: `${item.name} isn’t connected`,
      detail: <ConnectionStatus status={item.status} />, to: `/integrations/${item.id}`,
    })),
    ...displays.filter(display => display.activeRevisionId && display.lastSeenAt && !isOnline(display)).map(display => ({
      key: `display-${display.id}`, icon: DisplayIcon, tone: "warning" as const, title: `${display.name} is offline`,
      detail: `Last seen ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(display.lastSeenAt!))}`,
      to: `/displays/${display.id}`,
    })),
    ...displays.filter(display => display.activeRevisionId && !display.lastSeenAt).map(display => ({
      key: `unpaired-${display.id}`, icon: DisplayIcon, tone: "neutral" as const, title: `${display.name} isn’t paired`,
      detail: "Published, waiting for a screen", to: `/displays/${display.id}`,
    })),
    ...impacts.flatMap((impact, index) => {
      const controls = (impact.data ?? []).reduce((sum, display) => sum + display.controls.length, 0)
      return controls ? [{
        key: `readonly-${readOnly[index]!.id}`, icon: LockIcon, tone: "neutral" as const,
        title: `${controls} published ${controls === 1 ? "control is" : "controls are"} read-only`,
        detail: `Device control is off for ${readOnly[index]!.name}`,
        to: `/integrations/${readOnly[index]!.id}${readOnly[index]!.kind === "home-assistant" ? "?tab=settings" : ""}`,
      }] : []
    }),
  ]
  return <Panel title="Needs attention" action={items.length ? <StatusBadge tone="warning">{items.length}</StatusBadge> : undefined}>
    {items.length ? <ul className="-mx-4 -my-2 divide-y divide-haku-divider-subtle">
      {items.slice(0, 6).map(item => <li key={item.key}>
        <Link to={item.to} className="flex items-center gap-3 px-4 py-2.5 hover:bg-haku-raised">
          <span aria-hidden className={item.tone === "danger" ? "text-destructive-foreground" : item.tone === "warning" ? "text-warning-foreground" : "text-haku-secondary"}>
            <StudioIcon icon={item.tone === "neutral" ? item.icon : Alert02Icon} className="size-4" />
          </span>
          <span className="min-w-0 flex-1"><span className="block text-sm">{item.title}</span>
            <span className="block text-xs text-haku-secondary">{item.detail}</span></span>
          <StudioIcon icon={ArrowRight01Icon} className="size-4 text-haku-tertiary" />
        </Link>
      </li>)}
    </ul> : <div className="grid h-full min-h-40 place-content-center gap-2 text-center">
      <p className="text-sm">All clear</p>
      <p className="text-xs text-haku-secondary">Every display is online and every integration is connected.</p>
    </div>}
  </Panel>
}

function RecentActivity() {
  const activity = useQuery({ queryKey: ["overview", "activity"], refetchInterval: 60_000, queryFn: ({ signal }) => studioApi.ownerActivity(null, signal) })
  const events = activity.data?.items.slice(0, 6) ?? []
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return <Panel title="Recent activity" action={<Button variant="ghost" size="sm" render={<Link to="/activity" />}>All</Button>}>
    {activity.isError ? <p className="text-sm text-haku-secondary">{problemMessage(activity.error)}</p>
      : events.length ? <ul aria-label="Recent activity" className="-my-1 grid">
        {events.map(event => <li key={event.id} className="flex min-h-9 items-center gap-3 text-sm">
          <span aria-hidden className={event.result === "success" ? "size-1.5 shrink-0 rounded-full bg-haku-positive" : "size-1.5 shrink-0 rounded-full bg-haku-tertiary"} />
          <span className="min-w-0 flex-1 truncate">{Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : event.action}</span>
          <time className="font-mono text-xs text-haku-secondary" dateTime={event.at}>{day.format(new Date(event.at))}</time>
        </li>)}
      </ul> : <p className="text-sm text-haku-secondary">Changes will appear here as they occur.</p>}
  </Panel>
}

/** Every display's current Home page in miniature, with live values, refreshed every 15 seconds. */
function DisplayWall({ displays, spaceNames }: { displays: Display[]; spaceNames: Map<string, string> }) {
  return <Panel title="Display wall" action={<Button variant="ghost" size="sm" render={<Link to="/displays" />}>All displays</Button>}>
    {displays.length ? <ul aria-label="Display wall" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {displays.map(display => <li key={display.id}><WallTile display={display} space={spaceNames.get(display.spaceId)} /></li>)}
    </ul> : <div className="grid place-items-center gap-3 py-8 text-center">
      <p className="text-sm text-haku-secondary">No displays yet.</p>
      <Button variant="jade" render={<Link to="/displays" />}><StudioIcon icon={Add01Icon} />New display</Button>
    </div>}
  </Panel>
}

function WallTile({ display, space }: { display: Display; space?: string }) {
  const live = useQuery({
    queryKey: ["overview", "live", display.id, display.activeRevisionId], enabled: Boolean(display.activeRevisionId), refetchInterval: 15_000,
    queryFn: ({ signal }) => studioApi.ownerDisplayLive(display.id, signal),
  })
  const online = isOnline(display)
  return <Link to={`/displays/${display.id}`} className="group grid gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <div className="overflow-hidden rounded-xl border border-haku-divider bg-[#0b0c0e] transition-colors group-hover:border-haku-secondary">
      {live.data?.snapshot ? <Miniature snapshot={live.data.snapshot} />
        : <div className="grid aspect-[5/3] place-items-center text-xs text-haku-secondary">
          {display.activeRevisionId ? (live.isError ? "Preview unavailable" : <Spinner />) : "Not published yet"}
        </div>}
    </div>
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-sm">{display.name}</span>
      {!display.lastSeenAt ? <StatusBadge>Not paired</StatusBadge> : online ? <StatusBadge tone="positive">Online</StatusBadge> : <StatusBadge tone="warning">Offline</StatusBadge>}
    </div>
    <p className="-mt-1 truncate text-xs text-haku-secondary">{[space, live.data?.snapshot && `r·${live.data.snapshot.revisionId.slice(0, 7)}`].filter(Boolean).join(" · ")}</p>
  </Link>
}

/** Renders a display's Home page at its profile size, scaled into the tile. */
function Miniature({ snapshot }: { snapshot: V1RuntimeSnapshot }) {
  const { configuration } = snapshot
  const orientation = configuration.defaultOrientation
  const profile = configuration.profiles[orientation]
  const page = configuration.pages.find(item => item.id === configuration.homePageId) ?? configuration.pages[0]
  const layout = page?.layouts[orientation]
  const states = new Map(snapshot.widgets.map(widget => [widget.instanceId, widget]))
  // Histories and calendar ranges are read on request; the wall leaves those inputs loading. An unbound optional
  // calendar draws its dates (HAK-353).
  const packages = useMemo(() => packagesOf(snapshot), [snapshot])
  const timeZone = useHousehold().data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const firstWeekday = displayFirstWeekday(useHouseholdFormats())
  const [width, setWidth] = useState(0)
  // The snapshot carries the drawings its icons need, as the display gets them.
  useEffect(() => { if (snapshot.icons) registerIcons(snapshot.icons) }, [snapshot.icons])
  if (!profile || !page || !layout) return <div className="grid aspect-[5/3] place-items-center text-xs text-haku-secondary">No page for this orientation</div>
  const scale = width / profile.widthCssPx
  return <div ref={element => { if (element && element.clientWidth !== width) setWidth(element.clientWidth) }} aria-hidden
    style={{ height: width ? profile.heightCssPx * scale : undefined, aspectRatio: width ? undefined : `${profile.widthCssPx} / ${profile.heightCssPx}` }}>
    {width > 0 && <div style={{ width: profile.widthCssPx, height: profile.heightCssPx, transform: `scale(${scale})`, transformOrigin: "top left" }}
      className="[&>[data-haku-display-theme]]:size-full">
      <DisplaySurface>
        <DisplayGrid page={page} layout={layout} profile={pageProfile(configuration, page, orientation) ?? profile} renderWidget={(widget, rows, cols) => {
          const manifest = packages.get(widget.definitionId)
          const grid = pageProfile(configuration, page, orientation) ?? profile
          return manifest ? <HouseholdTile manifest={manifest} settings={widget.settings} cols={cols} rows={rows} profile={grid}
            resources={widgetResources(manifest, states.get(widget.id), widget.bindings, {},
              { settings: widget.settings, now: Date.now(), timeZone, firstWeekday })} /> : null
        }} />
      </DisplaySurface>
    </div>}
  </div>
}


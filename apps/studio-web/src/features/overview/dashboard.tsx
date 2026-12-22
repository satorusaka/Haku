import type { V1OwnerOverview } from "@haku/contracts"
import {
  Add01Icon,
  Alert02Icon,
  ArrowRight01Icon,
  LockIcon,
  Tv02Icon as DisplayIcon,
} from "@hugeicons/core-free-icons"
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query"
import { useId, type ReactNode } from "react"
import { Link } from "react-router"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, usePlotArea, XAxis, YAxis } from "recharts"
import { studioApi, type Display, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useWatchSpaceValues } from "@/api/studio-stream"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { DisplayPreview, DisplayStatus } from "@/features/displays/display-cards"
import { ConnectionStatus } from "@/features/integrations/integration-state"
import { actionLabels } from "@/features/operations/activity"
import { isOnline } from "@/lib/display-profile"
import { cn } from "@/lib/utils"
import { Band, CellTitle, ScrollRow } from "./band"

export type Range = V1OwnerOverview["range"]
const rangeLabels: Record<Range, string> = { "24h": "24 hours", "7d": "7 days", "30d": "30 days" }

// Series colours come from the Studio tokens, so they follow light and dark themes. The Tailwind theme is inline, so
// charts read the underlying custom properties directly.
const cta = "var(--haku-studio-primary-cta)"
const muted = "var(--haku-studio-text-tertiary)"
const gridLine = "var(--haku-studio-divider-subtle)"
const tickText = "var(--haku-studio-text-secondary)"
const series = {
  ready: cta, stale: "var(--warning)", unavailable: muted,
  publishing: cta, sharing: "var(--chart-1)", people: "var(--chart-4)", integrations: "var(--chart-3)",
  displays: "var(--chart-5)", other: muted,
}
const resources = [
  { label: "Live", now: "resourcesReady", color: series.ready },
  { label: "Stale", now: "resourcesStale", color: series.stale },
  { label: "No data", now: "resourcesUnavailable", color: series.unavailable },
] as const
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

const axis = { tick: { fontSize: 11, fill: tickText }, tickLine: false, axisLine: false }

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`
function average(values: number[]) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined }
function tick(range: Range) {
  const format = range === "24h"
    ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" })
    : new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return (value: string) => format.format(new Date(value))
}

function ChartTooltip({ active, payload, label, format }: {
  active?: boolean; payload?: { name?: string; value?: number; fill?: string }[]; label?: string; format?: (value: string) => string
}) {
  if (!active || !payload?.length) return null
  return <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
    {label && <p className="mb-1 text-haku-secondary">{format ? format(label) : label}</p>}
    {payload.map(item => <p key={item.name} className="flex items-center gap-2">
      <span aria-hidden className="size-2 rounded-full" style={{ background: item.fill }} />{item.name}
      <span className="ms-auto ps-3 font-mono tabular-nums">{typeof item.value === "number" ? Math.round(item.value * 10) / 10 : item.value}</span>
    </p>)}
  </div>
}

/** The Overview for an Owner (Haku Flows X7): what needs attention, then one band per topic, split by lines instead of cards. */
export function OwnerDashboard({ range, displays, integrations }: { range: Range; displays: Display[]; integrations: Integration[] }) {
  const overview = useQuery({
    queryKey: ["overview", range], refetchInterval: 60_000, placeholderData: keepPreviousData,
    queryFn: ({ signal }) => studioApi.ownerOverview(range, signal),
  })
  const data = overview.data
  return <>
    <NeedsAttention displays={displays} integrations={integrations} />
    <DisplaysBand displays={displays} data={data} />
    {overview.isError && <div className="border-b border-haku-divider-subtle p-4 sm:px-6 lg:px-10"><Alert variant="error">{problemMessage(overview.error)}</Alert></div>}
    {overview.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6 text-sm sm:px-6 lg:px-10"><Spinner />Loading history…</p> : data && <>
      <IntegrationsBand data={data} />
      <CommandsBand commands={data.commands} />
      <ChangesBand data={data} />
    </>}
  </>
}

/** Every display's Home page side by side, with live values pushed for their Spaces. */
function DisplaysBand({ displays, data }: { displays: Display[]; data?: V1OwnerOverview }) {
  useWatchSpaceValues(displays.filter(display => display.activeRevisionId).map(display => display.spaceId))
  const samples = data?.samples ?? []
  const availability = average(samples.filter(sample => sample.displaysTotal > 0).map(sample => sample.displaysOnline / sample.displaysTotal))
  const current = data?.current
  return <Band title="Displays" to="/displays" value={current && `${current.displaysOnline} / ${current.displaysTotal}`}
    detail={data && (availability === undefined ? "Collecting history" : `${percent(availability)} online over ${rangeLabels[data.range]}`)}
    warn={current && current.displaysOnline < current.displaysTotal}
    trend={current && samples.length > 0 ? {
      values: [...samples.map(sample => sample.displaysOnline), current.displaysOnline],
      max: Math.max(current.displaysTotal, ...samples.map(sample => sample.displaysTotal)),
    } : undefined}>
    {displays.length ? <ScrollRow label="Displays">
      {displays.map(display => <DisplayItem key={display.id} display={display} />)}
    </ScrollRow> : <div className="grid min-h-56 place-content-center justify-items-center gap-3 p-6">
      <p className="text-sm text-haku-secondary">No displays yet.</p>
      <Button variant="jade" render={<Link to="/displays" />}><StudioIcon icon={Add01Icon} />New display</Button>
    </div>}
  </Band>
}

/** As wide as its preview, which is 13rem tall at most, so screens of every shape share one line. */
function DisplayItem({ display }: { display: Display }) {
  const { profile } = display
  const ratio = profile ? profile.widthCssPx / profile.heightCssPx : 5 / 3
  return <li className="relative shrink-0" style={{ width: `min(max(${13 * ratio}rem + 14px, 9rem), 76vw)` }}>
    <div className="grid h-[calc(13rem+14px)] place-items-center"><DisplayPreview display={display} isOwner /></div>
    <Link to={`/displays/${display.id}`} className="mt-3 block truncate text-sm leading-5 outline-none after:absolute after:inset-0 after:z-10 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{display.name}</Link>
    <DisplayStatus display={display} />
  </li>
}

type Sample = V1OwnerOverview["samples"][number]
type ResourceKey = (typeof resources)[number]["now"]

/**
 * The stroke of one stacked band, clear between samples where the band is empty. Its line would otherwise lie exactly on
 * the band below and hide that one's.
 */
function BandStroke({ id, samples, band, color }: { id: string; samples: Sample[]; band: ResourceKey; color: string }) {
  const plot = usePlotArea()
  if (!plot) return null
  const last = samples.length - 1
  const shown = (index: number) => samples[index]![band] > 0 || samples[index + 1]![band] > 0
  // Samples are evenly spaced, so a hard stop at a sample's share of the width falls on that sample.
  const stops = samples.slice(0, last).flatMap((_, index) => index > 0 && shown(index) === shown(index - 1) ? [] : [
    ...(index > 0 ? [{ at: index / last, opacity: shown(index - 1) ? 1 : 0 }] : []),
    { at: index / last, opacity: shown(index) ? 1 : 0 },
  ])
  // In plot coordinates, because a flat line has no height for a gradient sized to its own box.
  return <defs>
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={plot.x} x2={plot.x + plot.width} y1={0} y2={0}>
      {stops.map((stop, index) => <stop key={index} offset={stop.at} stopColor={color} stopOpacity={stop.opacity} />)}
    </linearGradient>
  </defs>
}

/** The hovered sample's dot, left out where the band is empty. */
function BandDot({ cx, cy, payload, band, color }: { cx?: number; cy?: number; payload?: Sample; band: ResourceKey; color: string }) {
  return payload && payload[band] > 0 ? <circle data-band={band} cx={cx} cy={cy} r={4} fill={color} stroke="#fff" strokeWidth={2} /> : null
}

/** How many integrations are healthy, and how much of what they report is live. */
function IntegrationsBand({ data }: { data: V1OwnerOverview }) {
  const { current, samples, range } = data
  const uptime = average(samples.filter(sample => sample.integrationsTotal > 0).map(sample => sample.integrationsReady / sample.integrationsTotal))
  const format = tick(range)
  const strokes = useId()
  return <Band title="Integrations" to="/integrations" value={`${current.integrationsReady} / ${current.integrationsTotal}`}
    detail={uptime === undefined ? "Collecting history" : `${percent(uptime)} uptime over ${rangeLabels[range]}`}
    warn={current.integrationsReady < current.integrationsTotal}
    trend={samples.length > 0 ? {
      values: [...samples.map(sample => sample.integrationsReady), current.integrationsReady],
      max: Math.max(current.integrationsTotal, ...samples.map(sample => sample.integrationsTotal)),
    } : undefined}>
    <dl className="grid grid-cols-3 divide-x divide-haku-divider-subtle border-b border-haku-divider-subtle max-md:border-t">
      {resources.map(({ label, now, color }) => <div key={label} className="min-w-0 px-4 py-3 sm:px-6">
        <dt className="flex items-center gap-2 font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase"><Dot color={color} />{label}</dt>
        <dd className="mt-1 text-sm tabular-nums">{current[now]}</dd>
      </div>)}
    </dl>
    <div className="px-4 py-4 sm:px-6 lg:pe-10">
      {samples.length < 2 ? <p className="grid h-48 place-items-center text-center text-sm text-haku-secondary">The chart fills in as Haku collects samples.</p>
        : <div className="h-48" role="img" aria-label={`Live, stale and missing resources over ${rangeLabels[range]}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={samples} margin={{ top: 8, right: 0, bottom: 0, left: -24 }}>
              <CartesianGrid vertical={false} stroke={gridLine} />
              <XAxis dataKey="at" tickFormatter={format} minTickGap={48} {...axis} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip content={<ChartTooltip format={format} />} />
              {resources.map(({ now, color }) => <BandStroke key={now} id={`${strokes}-${now}`} samples={samples} band={now} color={color} />)}
              {resources.map(({ label, now, color }) => <Area key={label} name={label} dataKey={now} stackId="resources" type="monotone"
                stroke={`url(#${strokes}-${now})`} fill={color} fillOpacity={0.25} isAnimationActive={false}
                activeDot={({ cx, cy, payload }: { cx?: number; cy?: number; payload?: Sample }) => <BandDot cx={cx} cy={cy} payload={payload} band={now} color={color} />} />)}
            </AreaChart>
          </ResponsiveContainer>
        </div>}
    </div>
  </Band>
}

/** How the last day's controls ended, as shares of one bar. */
function CommandsBand({ commands }: { commands: V1OwnerOverview["commands"] }) {
  const total = outcomes.reduce((sum, outcome) => sum + commands[outcome.key], 0)
  const detail = [total ? `${percent(commands.confirmed / total)} confirmed` : "None sent", commands.pending && `${commands.pending} in flight`, "24 hours"]
  return <Band title="Commands" value={String(total)} detail={detail.filter(Boolean).join(" · ")} className="px-4 py-4 sm:px-6 md:py-6 lg:pe-10">
    <div aria-hidden className={cn("flex h-3 gap-0.5 overflow-hidden rounded-full", !total && "bg-haku-raised")}>
      {outcomes.map(outcome => commands[outcome.key] > 0 && <span key={outcome.key} style={{ background: outcome.color, flexGrow: commands[outcome.key] }} />)}
    </div>
    <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {outcomes.map(outcome => <div key={outcome.key}>
        <dt className="flex items-center gap-2 text-xs text-haku-secondary"><Dot color={outcome.color} />{outcome.label}</dt>
        <dd className="font-mono text-sm tabular-nums">{commands[outcome.key]}</dd>
      </div>)}
    </dl>
  </Band>
}

function ChangesBand({ data }: { data: V1OwnerOverview }) {
  const published = data.activity.reduce((sum, day) => sum + day.publishing, 0)
  // The server counts changes by day, so its shortest range is a week.
  const span = rangeLabels[data.range === "24h" ? "7d" : data.range]
  const day = tick("7d")
  return <Band title="Changes" value={String(published)} detail={`${published === 1 ? "Publication" : "Publications"} over ${span}`} className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    <div className="min-w-0 border-haku-divider-subtle p-4 max-lg:border-b sm:p-6 lg:border-e">
      {data.activity.length ? <div className="h-44" role="img" aria-label={`Changes per day by kind over ${span}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.activity} maxBarSize={56} margin={{ top: 8, right: 0, bottom: 0, left: -24 }}>
            <CartesianGrid vertical={false} stroke={gridLine} />
            <XAxis dataKey="day" tickFormatter={day} minTickGap={24} {...axis} />
            <YAxis allowDecimals={false} {...axis} />
            <Tooltip cursor={{ fill: "var(--haku-studio-raised)" }} content={<ChartTooltip format={day} />} />
            {activityKeys.map(key => <Bar key={key} name={activityLabels[key]} dataKey={key} stackId="activity" fill={series[key]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div> : <p className="grid h-44 place-items-center text-sm text-haku-secondary">No recorded changes in this range.</p>}
      <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-haku-secondary">
        {activityKeys.map(key => <li key={key} className="flex items-center gap-1.5"><Dot color={series[key]} />{activityLabels[key]}</li>)}
      </ul>
    </div>
    <RecentActivity />
  </Band>
}

function Dot({ color }: { color: string }) {
  return <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
}

/** One thing to look at, as a row that opens the place to fix it. */
function AttentionRow({ to, tone, icon, title, detail }: {
  to: string; tone: "danger" | "warning" | "neutral"; icon: typeof Alert02Icon; title: string; detail: ReactNode
}) {
  return <li className="border-b border-haku-divider-subtle">
    <Link to={to} className="flex items-center gap-3 px-4 py-3 text-sm outline-none transition-colors hover:bg-haku-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-6 lg:px-10">
      <StudioIcon icon={icon} aria-hidden className={cn("size-4 shrink-0", { danger: "text-destructive-foreground", warning: "text-warning-foreground", neutral: "text-haku-secondary" }[tone])} />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3"><span>{title}</span><span className="text-xs text-haku-secondary">{detail}</span></span>
      <StudioIcon icon={ArrowRight01Icon} aria-hidden className="size-4 shrink-0 text-haku-tertiary" />
    </Link>
  </li>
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
      key: `integration-${item.id}`, icon: Alert02Icon, tone: "danger" as const, title: `${item.name} isn’t connected`,
      detail: <ConnectionStatus status={item.status} />, to: `/integrations/${item.id}`,
    })),
    ...displays.filter(display => display.activeRevisionId && display.lastSeenAt && !isOnline(display)).map(display => ({
      key: `display-${display.id}`, icon: Alert02Icon, tone: "warning" as const, title: `${display.name} is offline`,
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
        to: `/integrations/${readOnly[index]!.id}?tab=settings`,
      }] : []
    }),
  ]
  return items.length > 0 && <ul aria-label="Needs attention">
    {items.slice(0, 6).map(({ key, ...item }) => <AttentionRow key={key} {...item} />)}
  </ul>
}

function RecentActivity() {
  const activity = useQuery({ queryKey: ["overview", "activity"], refetchInterval: 60_000, queryFn: ({ signal }) => studioApi.ownerActivity(null, signal) })
  const events = activity.data?.items.slice(0, 5) ?? []
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return <section aria-label="Recent activity" className="group relative isolate min-w-0 p-4 transition-colors hover:bg-haku-raised sm:p-6 lg:pe-10">
    <CellTitle to="/activity">Recent activity</CellTitle>
    {activity.isError ? <p className="mt-2 text-sm text-haku-secondary">{problemMessage(activity.error)}</p>
      : events.length ? <ul className="mt-1 grid">
        {events.map(event => <li key={event.id} className="flex min-h-9 items-center gap-3 text-sm">
          <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", event.result === "success" ? "bg-haku-positive" : "bg-haku-tertiary")} />
          <span className="min-w-0 flex-1 truncate">{Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : event.action}</span>
          <time className="font-mono text-xs text-haku-secondary" dateTime={event.at}>{day.format(new Date(event.at))}</time>
        </li>)}
      </ul> : !activity.isPending && <p className="mt-2 text-sm text-haku-secondary">Changes will appear here as they occur.</p>}
  </section>
}

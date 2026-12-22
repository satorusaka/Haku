// MOCK for design review: three Overview directions without cards (?layout=a|b|c). Not for merging.
import { Add01Icon, Alert02Icon, ArrowLeft01Icon, ArrowRight01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, XAxis, YAxis } from "recharts"
import type { V1OwnerOverview } from "@haku/contracts"
import { studioApi, type Display, type Integration } from "@/api/client"
import { useWatchSpaceValues } from "@/api/studio-stream"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Preview, Status } from "@/features/displays/display-cards"
import { isOnline } from "@/lib/display-profile"
import { cn } from "@/lib/utils"
import {
  activityKeys, activityLabels, average, CommandDonut, Flat, gridLine, Legend, NeedsAttention, outcomes, Panel, percent,
  rangeLabels, RecentActivity, series, tick, tickText, type Range,
} from "./dashboard"

const rule = "border-haku-divider-subtle"
const pad = "px-4 py-4 sm:px-6 sm:py-5"
const cell = cn("border-e border-b", rule, pad)
const mono = "font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase"
const axis = { tick: { fontSize: 11, fill: tickText }, tickLine: false, axisLine: false }

type Props = { variant: string; summary: string; displays: Display[]; spaceNames: Map<string, string>; integrations: Integration[] }

export function OverviewMock(props: Props) {
  const { displays, variant } = props
  const [range, setRange] = useState<Range>("7d")
  const query = useQuery({ queryKey: ["overview", range], queryFn: ({ signal }) => studioApi.ownerOverview(range, signal) })
  useWatchSpaceValues(displays.filter(display => display.activeRevisionId).map(display => display.spaceId))
  const picker = <ChoiceSegments aria-label="Range" value={range} onChange={setRange} itemClassName="text-haku-secondary hover:text-foreground"
    options={(["24h", "7d", "30d"] as const).map(value => ({ value, label: value }))} />
  const Layout = variant === "b" ? Rail : variant === "c" ? Bands : Ruled
  return <div data-flat className="flex min-h-[calc(100dvh-3.5rem)] flex-1 flex-col">
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-4 px-4 pt-4 pb-4 sm:px-6 sm:pb-6 lg:px-10 lg:pt-7">
      <div className="min-w-0">
        <h1 className="text-2xl leading-8 font-normal">Overview</h1>
        <p className="mt-1 text-sm text-haku-secondary sm:mt-2">{props.summary}</p>
      </div>
      {/* On a phone the actions are icons beside the title, and the range takes its own full-width row. */}
      <div className="flex shrink-0 items-center gap-2">
        {variant === "c" && <div className="me-2 max-sm:hidden">{picker}</div>}
        <Button variant="outline" className="max-sm:size-10 max-sm:p-0" aria-label="Invite Editor" render={<Link to="/people" />}><StudioIcon icon={UserAdd01Icon} /><span className="max-sm:hidden">Invite Editor</span></Button>
        <Button variant="jade" className="max-sm:size-10 max-sm:p-0" aria-label="New display" render={<Link to="/displays" />}><StudioIcon icon={Add01Icon} /><span className="max-sm:hidden">New display</span></Button>
      </div>
      {variant === "c" && <div className="w-full sm:hidden [&>*]:flex [&>*]:w-full [&>*>*]:flex-1">{picker}</div>}
    </header>
    {query.data && <Layout {...props} data={query.data} range={range} picker={picker} />}
  </div>
}
type LayoutProps = Props & { data: V1OwnerOverview; range: Range; picker: ReactNode }

function facts({ data, range }: LayoutProps) {
  const { samples, current } = data
  const up = average(samples.map(s => s.displaysOnline / (s.displaysTotal || 1))) ?? 0
  const ready = average(samples.map(s => s.integrationsReady / (s.integrationsTotal || 1))) ?? 0
  const sent = outcomes.reduce((sum, outcome) => sum + data.commands[outcome.key], 0)
  const published = data.activity.reduce((sum, day) => sum + day.publishing, 0)
  const days = data.activity.filter(day => day.publishing).length
  return {
    sent,
    list: [
      { label: "Displays online", value: `${current.displaysOnline} / ${current.displaysTotal}`, detail: `${percent(up)} online over ${rangeLabels[range]}`, warn: current.displaysOnline < current.displaysTotal, color: series.online, trend: samples.map(s => s.displaysOnline) },
      { label: "Integrations healthy", value: `${current.integrationsReady} / ${current.integrationsTotal}`, detail: `${percent(ready)} uptime over ${rangeLabels[range]}`, warn: false, color: series.ready, trend: samples.map(s => s.integrationsReady) },
      { label: "Commands · 24 hours", value: `${sent}`, detail: sent ? `${percent(data.commands.confirmed / sent)} confirmed` : "No controls used today", warn: false, color: series.online, trend: undefined },
      { label: `Publications · ${rangeLabels[range]}`, value: `${published}`, detail: `${days} active days`, warn: false, color: series.sharing, trend: data.activity.map(day => day.publishing) },
    ],
  }
}

function DisplayCell({ display, space, className }: { display: Display; space?: string; className?: string }) {
  return <li className={cn("relative isolate min-w-0 border-e border-b transition-colors hover:bg-haku-raised", rule, className)}>
    <div className="flex items-start gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
      <div className="min-w-0 flex-1">
        <Link to={`/displays/${display.id}`} className="block truncate text-sm leading-5 outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{display.name}</Link>
        <Status display={display} />
      </div>
      <span className="shrink-0 text-xs leading-5 text-haku-secondary">{space}</span>
    </div>
    <div className="grid h-68 place-items-center px-4 sm:px-6"><Preview display={display} isOwner /></div>
  </li>
}

function Fleet({ data, range, className, height = "h-56", dataOnly }: { dataOnly?: boolean; data: V1OwnerOverview; range: Range; className?: string; height?: string }) {
  return <div className={cn(height, className)} role="img" aria-label="Fleet health">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data.samples} margin={{ top: 8, right: 0, bottom: 0, left: -24 }}>
        <CartesianGrid vertical={false} stroke={gridLine} />
        <XAxis dataKey="at" tickFormatter={tick(range)} minTickGap={48} {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Area dataKey="resourcesReady" stackId="r" type="monotone" stroke={dataOnly ? series.online : series.ready} fill={dataOnly ? series.online : series.ready} fillOpacity={0.25} isAnimationActive={false} />
        <Area dataKey="resourcesStale" stackId="r" type="monotone" stroke={series.stale} fill={series.stale} fillOpacity={0.25} isAnimationActive={false} />
        <Area dataKey="resourcesUnavailable" stackId="r" type="monotone" stroke={series.unavailable} fill={series.unavailable} fillOpacity={0.2} isAnimationActive={false} />
        {!dataOnly && <Line dataKey="displaysOnline" type="stepAfter" stroke={series.online} strokeWidth={2} dot={false} isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  </div>
}
const fleetLegend = <Legend items={[["Displays online", series.online], ["Live", series.ready], ["Stale", series.stale], ["No data", series.unavailable]]} />

function ActivityChart({ data, height = "h-52" }: { data: V1OwnerOverview; height?: string }) {
  return <><div className={height} role="img" aria-label="Changes per day">
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data.activity} margin={{ top: 8, right: 0, bottom: 0, left: -24 }} maxBarSize={56}>
        <CartesianGrid vertical={false} stroke={gridLine} />
        <XAxis dataKey="day" tickFormatter={tick("7d")} {...axis} /><YAxis allowDecimals={false} {...axis} />
        {activityKeys.map(key => <Bar key={key} dataKey={key} stackId="a" fill={series[key]} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  </div><Legend wrap items={activityKeys.map(key => [activityLabels[key], series[key]])} /></>
}

function Trend({ values, color, id }: { values?: number[]; color: string; id: string }) {
  return <div aria-hidden className="mt-3 h-10">{values && <ResponsiveContainer width="100%" height="100%">
    <AreaChart data={values.map(value => ({ value }))} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <YAxis hide domain={[0, "dataMax"]} />
      <Area dataKey="value" type="monotone" stroke={color} strokeWidth={1.5} fill={`url(#${id})`} isAnimationActive={false} />
    </AreaChart>
  </ResponsiveContainer>}</div>
}

/** A: one four-column grid. Every section is a run of cells, so the vertical lines carry through the whole page. */
function Ruled(props: LayoutProps) {
  const { displays, spaceNames, integrations, data, range, picker } = props
  const missing = (4 - displays.length % 4) % 4
  return <Flat value={{ cell, rows: 7 }}><div className={cn("flex flex-1 flex-col overflow-x-clip border-t", rule)}>
    <div className="-me-px grid sm:grid-cols-2 xl:grid-cols-4">
      <ul aria-label="Displays" className="contents">
        {displays.map(display => <DisplayCell key={display.id} display={display} space={spaceNames.get(display.spaceId)} />)}
        {Array.from({ length: missing }, (_, index) => <li key={index} aria-hidden className={cn("border-e border-b max-xl:hidden", rule)} />)}
        {displays.length % 2 === 1 && <li aria-hidden className={cn("hidden border-e border-b sm:max-xl:block", rule)} />}
      </ul>
      <div className={cn("col-span-full flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6", rule)}>
        {picker}<p className="text-xs text-haku-secondary">Updated 9:28 AM</p>
      </div>
      {facts(props).list.map((fact, index) => <div key={fact.label} className={cn("min-w-0", cell)}>
        <p className="text-xs text-haku-secondary">{fact.label}</p>
        <p className="mt-1 font-mono text-2xl tabular-nums">{fact.value}</p>
        <p className={cn("mt-1 text-xs", fact.warn ? "text-warning-foreground" : "text-haku-secondary")}>{fact.detail}</p>
        <Trend values={fact.trend} color={fact.color} id={`a${index}`} />
      </div>)}
      <Panel title="Fleet health" action={fleetLegend} className="sm:col-span-2 xl:col-span-3"><Fleet data={data} range={range} /></Panel>
      <div className="grid min-w-0 max-xl:order-first sm:max-xl:col-span-2"><NeedsAttention displays={displays} integrations={integrations} /></div>
      <Panel title="Activity · 7 days" className="sm:col-span-2"><ActivityChart data={data} /></Panel>
      <Panel title="Commands · 24 hours"><CommandDonut commands={data.commands} total={facts(props).sent} /></Panel>
      <RecentActivity />
    </div>
    <div aria-hidden className="-me-px grid min-h-10 flex-1 grid-cols-4 max-xl:hidden">{[0, 1, 2, 3].map(index => <div key={index} className={cn("border-e", rule)} />)}</div>
  </div></Flat>
}

/** B: screens and charts on the left, a rail on the right for what needs you and what changed. */
function Rail(props: LayoutProps) {
  const { displays, spaceNames, integrations, data, range, picker } = props
  const wide = displays.length > 2
  return <div className={cn("grid flex-1 border-t xl:grid-cols-[minmax(0,1fr)_23rem]", rule)}>
    <Flat value={{ cell, rows: 7 }}><div className={cn("flex min-w-0 flex-col overflow-x-clip xl:border-e", rule)}>
      <ul aria-label="Displays" className={cn("-me-px grid sm:grid-cols-2", wide && "2xl:grid-cols-3")}>
        {displays.map(display => <DisplayCell key={display.id} display={display} space={spaceNames.get(display.spaceId)} />)}
        {displays.length % 2 === 1 && <li aria-hidden className={cn("hidden border-e border-b sm:block", rule, wide && "2xl:hidden")} />}
        {wide && Array.from({ length: (3 - displays.length % 3) % 3 }, (_, index) => <li key={index} aria-hidden className={cn("border-e border-b max-2xl:hidden", rule)} />)}
      </ul>
      <dl className="-me-px grid grid-cols-2 lg:grid-cols-4">
        {facts(props).list.map(fact => <div key={fact.label} className={cn("min-w-0", cell)}>
          <dt className={cn("truncate", mono)}>{fact.label.split(" · ")[0]}</dt>
          <dd className="mt-1.5 font-mono text-xl tabular-nums">{fact.value}</dd>
          <dd className={cn("mt-0.5 text-xs", fact.warn ? "text-warning-foreground" : "text-haku-secondary")}>{fact.detail}</dd>
        </div>)}
      </dl>
      <div className="-me-px grid"><Panel title="Fleet health" action={<div className="flex items-center gap-4">{fleetLegend}{picker}</div>}><Fleet data={data} range={range} height="h-64" /></Panel></div>
      <div className="-me-px grid flex-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Activity · 7 days"><ActivityChart data={data} /></Panel>
        <Panel title="Commands · 24 hours"><CommandDonut commands={data.commands} total={facts(props).sent} /></Panel>
      </div>
    </div></Flat>
    <aside className="flex min-w-0 flex-col">
      <Flat value={{ cell: cn("border-b", rule, pad), rows: 14 }}><div className="[&_.min-h-40]:min-h-0"><NeedsAttention displays={displays} integrations={integrations} /></div></Flat>
      <Flat value={{ cell: pad, rows: 14 }}><RecentActivity /></Flat>
    </aside>
  </div>
}

/** A faint trend that sits in the bottom third of the label column. It has no axis, and only the dot at the end, now, has colour. */
function QuietTrend({ values, max, id, warn }: { values: number[]; max: number; id: string; warn?: boolean }) {
  if (values.length < 2) return null
  const y = (value: number) => 100 - 100 * value / (max || 1)
  const path = values.map((value, index) => index ? `H${100 * index / (values.length - 1)}V${y(value)}` : `M0 ${y(value)}`).join("")
  return <div aria-hidden className="relative mx-4 mt-6 mb-5 h-12 text-haku-tertiary sm:mx-6 md:mt-auto md:mb-6 md:h-20 lg:ms-10">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
        <stop offset="0%" stopColor="currentColor" stopOpacity={0.12} /><stop offset="100%" stopColor="currentColor" stopOpacity={0} />
      </linearGradient></defs>
      <path d={`${path}V100H0Z`} fill={`url(#${id})`} />
      <path d={path} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
    </svg>
    <span className={cn("absolute right-0 size-1.5 translate-x-1/2 -translate-y-1/2 rounded-full", warn ? "bg-warning" : "bg-haku-positive")} style={{ top: `${y(values.at(-1)!)}%` }} />
  </div>
}

/** A row that fades out on whichever side has more, with a button to move there. Touch screens swipe instead. */
function DisplayRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  useEffect(() => {
    const row = ref.current!
    const update = () => setMore({ start: row.scrollLeft > 4, end: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 })
    const observer = new ResizeObserver(update)
    observer.observe(row); for (const item of row.children) observer.observe(item)
    row.addEventListener("scroll", update, { passive: true })
    return () => { observer.disconnect(); row.removeEventListener("scroll", update) }
  }, [children])
  const move = (direction: 1 | -1) => {
    const row = ref.current!
    row.scrollBy({ left: direction * row.clientWidth * 0.7, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  }
  const mask = `linear-gradient(to right, ${more.start ? "transparent, #000 var(--fade)" : "#000, #000"}, ${more.end ? "#000 calc(100% - var(--fade)), transparent" : "#000"})`
  const button = "absolute top-[calc(1.5rem+7px+6.5rem)] z-10 -translate-y-1/2 rounded-full bg-background! shadow-md pointer-coarse:hidden"
  return <div className="relative">
    <ul ref={ref} aria-label="Displays" className="flex gap-6 overflow-x-auto px-4 py-6 sm:gap-10 sm:px-6 [--fade:3rem] [scrollbar-width:none] sm:[--fade:9rem] lg:pe-10" style={{ maskImage: mask }}>{children}</ul>
    {more.start && <Button variant="outline" size="icon" aria-label="Previous displays" className={cn(button, "left-4")} onClick={() => move(-1)}><StudioIcon icon={ArrowLeft01Icon} /></Button>}
    {more.end && <Button variant="outline" size="icon" aria-label="More displays" className={cn(button, "right-4")} onClick={() => move(1)}><StudioIcon icon={ArrowRight01Icon} /></Button>}
  </div>
}

function Band({ title, value, detail, warn, action, children, flush, trend, max, to }: {
  /** Where the whole label cell leads. */
  to?: string;
  trend?: number[]; max?: number
  title: string; value?: string; detail?: string; warn?: boolean; action?: ReactNode; children: ReactNode; flush?: boolean
}) {
  return <section aria-label={title} className={cn("grid border-b md:grid-cols-[15rem_minmax(0,1fr)]", rule)}>
    <header className={cn("group relative isolate flex min-w-0 flex-col md:border-e", to && "transition-colors hover:bg-haku-raised", rule)}>
      <div className={cn("px-4 pt-4 sm:px-6 md:pt-6 lg:ps-10", !trend && "md:pb-6")}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">{to ? <Link to={to} className="outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{title}</Link> : title}</h2>
          {to && <StudioIcon icon={ArrowRight01Icon} aria-hidden className="size-4 text-haku-tertiary transition-colors group-hover:text-foreground" />}
        </div>
        {value && <p className="mt-2 font-mono text-3xl tabular-nums">{value}</p>}
        {detail && <p className={cn("mt-1 text-xs", warn ? "text-warning-foreground" : "text-haku-secondary")}>{detail}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
      {trend && <QuietTrend values={trend} max={max ?? 1} warn={warn} id={`quiet-${title.toLowerCase()}`} />}
    </header>
    <div className={cn("min-w-0", !flush && "px-4 py-4 sm:px-6 md:py-6 lg:pe-10")}>{children}</div>
  </section>
}

/** C: one band per question. The answer sits in the left column as a number, the evidence runs to the right edge. */
function Bands(props: LayoutProps) {
  const { displays, data, range } = props
  const { list: [online, health, commands, published], sent } = facts(props)
  const offline = displays.filter(display => display.lastSeenAt && !isOnline(display))
  const { current } = data
  return <Flat value={{ cell: "", rows: 5 }}><div className={cn("flex flex-1 flex-col border-t", rule)}>
    {offline.length > 0 && <ul aria-label="Needs attention">{offline.map(display => <li key={display.id} className={cn("border-b", rule)}>
      <Link to={`/displays/${display.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-haku-raised sm:px-6 lg:px-10">
        <StudioIcon icon={Alert02Icon} className="size-4 text-warning-foreground" />{display.name} is offline
        <span className="text-xs text-haku-secondary">Last seen {new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeStyle: undefined, hour: "numeric", minute: "2-digit" }).format(new Date(display.lastSeenAt!))}</span>
        <StudioIcon icon={ArrowRight01Icon} className="ms-auto size-4 text-haku-tertiary" />
      </Link></li>)}</ul>}
    <Band title="Displays" to="/displays" value={online!.value} detail={online!.detail} warn={online!.warn} trend={online!.trend} max={current.displaysTotal} flush>
      <DisplayRow>
        {displays.map(display => {
          const ratio = display.profile ? display.profile.widthCssPx / display.profile.heightCssPx : 5 / 3
          return <li key={display.id} className="relative shrink-0" style={{ width: `min(max(${13 * ratio}rem + 14px, 9rem), 76vw)` }}>
            <div className="grid h-[calc(13rem+14px)] place-items-center"><Preview display={display} isOwner /></div>
            <Link to={`/displays/${display.id}`} className="mt-3 block truncate text-sm leading-5 after:absolute after:inset-0">{display.name}</Link>
            <Status display={display} />
          </li>
        })}
      </DisplayRow>
    </Band>
    <Band title="Integrations" to="/integrations" value={health!.value} detail={health!.detail} trend={health!.trend} max={current.integrationsTotal} flush>
      <dl className={cn("grid grid-cols-3 divide-x border-b divide-haku-divider-subtle max-md:border-t", rule)}>
        {([["Live", current.resourcesReady, series.online], ["Stale", current.resourcesStale, series.stale], ["No data", current.resourcesUnavailable, series.unavailable]] as const).map(([label, value, color]) =>
          <div key={label} className="px-4 py-3 sm:px-6"><dt className={cn("flex items-center gap-2", mono)}><span className="size-1.5 rounded-full" style={{ background: color }} />{label}</dt><dd className="mt-1 text-sm tabular-nums">{value}</dd></div>)}
      </dl>
      <div className="px-4 py-4 sm:px-6 lg:pe-10"><Fleet data={data} range={range} height="h-48" dataOnly /></div>
    </Band>
    <Band title="Commands" value={commands!.value} detail={`${commands!.detail} · 24 hours`}>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {sent > 0 && outcomes.map(outcome => data.commands[outcome.key] > 0 && <span key={outcome.key} style={{ background: outcome.color, flex: data.commands[outcome.key] }} />)}
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        {outcomes.map(outcome => <li key={outcome.key}><span className="flex items-center gap-2 text-xs text-haku-secondary"><span className="size-1.5 rounded-full" style={{ background: outcome.color }} />{outcome.label}</span>
          <span className="font-mono tabular-nums">{data.commands[outcome.key]}</span></li>)}
      </ul>
    </Band>
    <Band title="Changes" value={published!.value} detail={`Publications over ${rangeLabels[range]}`} flush>
      <div className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className={cn("p-4 max-lg:border-b sm:p-6 lg:border-e", rule)}><ActivityChart data={data} height="h-44" /></div>
        <div className="group relative isolate p-4 transition-colors hover:bg-haku-raised sm:p-6 lg:pe-10"><Flat value={{ cell: "", rows: 5, to: "/activity" }}><RecentActivity /></Flat></div>
      </div>
    </Band>
    <div aria-hidden className={cn("w-60 flex-1 border-e max-md:hidden", rule)} />
  </div></Flat>
}

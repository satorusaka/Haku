// Chart chrome and words (HAK-230, Widget Framework doc 17): measured tick ladders, zone-anchored time ticks, the latest
// legend and the accessible description. Pure: text is measured by a function the host supplies.
import { historyFresh, historyTime, summarizeHistory, type HistoryReport, type WidgetDrawnChart } from '@haku/contracts/widgets'

export type Measure = (text: string) => number
export type TickLabel = { at: number; text: string; anchor: 'start' | 'middle' | 'end' }
export type TextEnv = { locale: string; timeZone: string; hourCycle?: 'h12' | 'h23' }

const minute = 60_000
/** Time tick intervals in minutes, finest first. Days and weeks align to the zone's midnights and its Mondays. */
export const timeLadder = [15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080] as const

type Local = { minutes: number; day: number; weekday: number; offset: string }
const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(key: string, make: () => Intl.DateTimeFormat) {
  let value = formatters.get(key)
  if (!value) formatters.set(key, value = make())
  return value
}
const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
/** The zone when Intl knows it, else UTC. */
export function knownZone(zone: string | undefined): string {
  if (!zone) return 'UTC'
  try { formatter('zone|' + zone, () => new Intl.DateTimeFormat('en-US', { timeZone: zone })); return zone } catch { return 'UTC' }
}
/** The zone's wall clock at an instant: minutes into the day, the civil day number, weekday (Sunday 0) and offset. */
export function local(time: number, zone: string): Local {
  const parts = Object.fromEntries(formatter('parts|' + zone, () => new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short', timeZoneName: 'shortOffset',
  })).formatToParts(time).map(part => [part.type, part.value]))
  const day = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000
  return { minutes: Number(parts.hour) * 60 + Number(parts.minute), day, weekday: weekdays[parts.weekday!] ?? 0, offset: parts.timeZoneName ?? '' }
}

/** Instants inside [start, end] where the zone's wall clock sits on the interval. Every real offset is a whole quarter hour. */
export function timeTicks(start: number, end: number, interval: number, env: TextEnv) {
  const ticks: { t: number; local: Local }[] = []
  for (let t = Math.ceil(start / (15 * minute)) * 15 * minute; t <= end; t += 15 * minute) {
    const at = local(t, env.timeZone)
    const on = interval < 1440 ? at.minutes % interval === 0
      : at.minutes === 0 && (interval === 10080 ? at.weekday === 1 : at.day % (interval / 1440) === 0)
    if (on) ticks.push({ t, local: at })
  }
  return ticks
}

function timeText(t: number, interval: number, at: Local, env: TextEnv, days = true) {
  // A day boundary on a sub-day ladder names the day when the window spans days; day ladders show weekday and date.
  if (interval >= 1440 || days && at.minutes === 0 && interval < 1440 && interval >= 360)
    return formatter('day|' + env.locale + env.timeZone, () => new Intl.DateTimeFormat(env.locale, { timeZone: env.timeZone, weekday: 'short', day: 'numeric' })).format(t)
  return formatter('time|' + env.locale + env.timeZone + env.hourCycle, () => new Intl.DateTimeFormat(env.locale, {
    timeZone: env.timeZone, hour: '2-digit', minute: '2-digit', ...(env.hourCycle ? { hourCycle: env.hourCycle } : {}),
  })).format(t)
}

/** Labels centred on their ticks, kept inside [0, width]; null if any two are closer than the gap. */
function place(items: { x: number; text: string }[], width: number, measure: Measure, gap: number): TickLabel[] | null {
  let right = -Infinity
  const out: TickLabel[] = []
  for (const { x, text } of items) {
    const w = measure(text)
    if (w > width) return null
    let left = x - w / 2, anchor: TickLabel['anchor'] = 'middle', at = x
    if (left < 0) { left = 0; anchor = 'start'; at = 0 }
    if (left + w > width) { left = width - w; anchor = 'end'; at = width }
    if (left < right + gap) return null
    right = left + w
    out.push({ at, text, anchor })
  }
  return out
}

/**
 * The densest time ladder whose labels do not collide at this width. Repeated local times (a DST fall-back) carry their
 * offset. If no ladder fits, the window's two ends; if even they collide, none, and the description carries the range.
 */
/** Each axis shows at most this many labels; validation charges chart chrome at the same limit. */
export const maxTicks = 16
export function chooseTimeTicks(start: number, end: number, width: number, measure: Measure, env: TextEnv, gap: number) {
  // A window of a day or less reads as clock times; its closing midnight, the next day's 00:00, is left out (HAK-488).
  const days = end - start > 25 * 3_600_000
  for (const interval of timeLadder) {
    const ticks = timeTicks(start, end, interval, env).filter(tick => days || interval >= 1440 || tick.t < end)
    if (ticks.length < 2 || ticks.length > Math.min(maxTicks, width / 8)) continue
    const seen = new Set<string>()
    const items = ticks.map(({ t, local: at }) => {
      let text = timeText(t, interval, at, env, days)
      if (seen.has(text)) text += ' ' + at.offset
      seen.add(text)
      return { x: width * (t - start) / (end - start), text }
    })
    const placed = place(items, width, measure, gap)
    if (placed) return { interval, labels: placed }
  }
  const ends = place([start, end].map(t => ({ x: width * (t - start) / (end - start), text: timeText(t, 15, local(t, env.timeZone), env) })), width, measure, gap)
  return { interval: undefined, labels: ends ?? [] }
}

/** Decimals that show a step exactly, at most three. */
export const stepDecimals = (step: number) => Math.min(3, (String(Number(step.toPrecision(6))).split('.')[1] ?? '').length)
const numberFormats = new Map<string, Intl.NumberFormat>()
export function formatNumber(value: number, decimals: number, env: TextEnv) {
  const key = env.locale + '|' + decimals
  let format = numberFormats.get(key)
  if (!format) numberFormats.set(key, format = new Intl.NumberFormat(env.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }))
  return format.format(value === 0 ? 0 : value) // No negative zero.
}

/** Value ticks: the fit step, coarsened by 2, 5 and 10 until labels clear each other vertically. The top carries the unit. */
export function chooseValueTicks(domain: [number, number], step: number | undefined, height: number, lineHeight: number, unit: string | undefined, env: TextEnv) {
  const span = domain[1] - domain[0]
  const base = step ?? span / 4
  for (const factor of [1, 2, 5, 10, 20, 50]) {
    const tick = base * factor
    if (height * tick / span < lineHeight * 1.3 || span / tick + 1 > maxTicks) continue
    const values: number[] = []
    for (let v = Math.ceil(domain[0] / tick - 1e-9) * tick; v <= domain[1] + tick * 1e-9; v += tick) values.push(Number(v.toPrecision(12)))
    if (values.length < 2) break
    const decimals = stepDecimals(tick)
    return values.map((value, i) => ({ value, y: height * (domain[1] - value) / span,
      text: formatNumber(value, decimals, env) + (unit && i === values.length - 1 ? ' ' + unit : '') }))
  }
  // Too short for two clear labels: just the top, with its unit.
  return [{ value: domain[1], y: 0, text: formatNumber(domain[1], stepDecimals(base), env) + (unit ? ' ' + unit : '') }]
}

// ---- Words ----
/** `items`: a source that is not history, such as a list input's entries, described by what it lists (HAK-484, HAK-486). */
export type DescribedSource = { label: string; report?: HistoryReport; unit?: string; items?: Record<string, unknown>[] }
const plural = (count: number, one: string, other: string) => `${count === 1 ? 'one' : count} ${count === 1 ? one : other}`
function duration(ms: number) {
  const minutes = Math.round(ms / minute)
  if (minutes < 60) return plural(minutes, 'minute', 'minutes')
  const hours = Math.round(minutes / 6) / 10
  if (hours < 48) return plural(hours, 'hour', 'hours')
  return plural(Math.round(hours / 24), 'day', 'days')
}
export function windowPhrase(report: HistoryReport, env: TextEnv) {
  const span = historyTime(report.window.end)! - historyTime(report.window.start)!
  const start = local(historyTime(report.window.start)!, env.timeZone)
  if (span >= 82_800_000 && span <= 90_000_000 && start.minutes === 0) return 'today'
  // A calendar month (HAK-488): midnight on the 1st, 28 to 31 days.
  const date = formatter('date|' + env.timeZone, () => new Intl.DateTimeFormat('en-US', { timeZone: env.timeZone, day: 'numeric' })).format(historyTime(report.window.start)!)
  if (span >= 27 * 86_400_000 && span <= 32 * 86_400_000 && start.minutes === 0 && date === '1') return 'this month'
  return 'last ' + duration(span)
}
export const clockText = (t: number, env: TextEnv) => timeText(t, 15, local(t, env.timeZone), env)
/** A period's label for the current-label pill (HAK-485): the day for a bucket of a day or more, else the clock time. */
export const periodText = (t: number, span: number, env: TextEnv) => timeText(t, span >= 86_400_000 ? 1440 : 15, local(t, env.timeZone), env)

const dayFormats: Intl.DateTimeFormatOptions[] = [{ weekday: 'short', day: 'numeric' }, { weekday: 'short' }, { weekday: 'narrow' }]
/** "Today" in the locale's words, for the pill on a day bar that reaches now. */
const todays = new Map<string, string>()
const today = (locale: string) => {
  let word = todays.get(locale)
  if (word === undefined) todays.set(locale, word = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'day'))
  return word
}
/**
 * Day bars name each bar (HAK-484): the weekday and date under every bucket of a day or more, else the short or narrow
 * weekday, whichever fits first. With the short weekday a bar that reaches now reads "today" in the pill (HAK-488).
 * Too many to name each, such as a month of days, they show the date every seventh bar from the first, and the last
 * (1, 8, 15, 22, 30). Undefined when the buckets are shorter than a day or even those collide; the time ladder labels
 * the axis then. `text` formats the current-label pill the same way.
 */
export function chooseBucketLabels(buckets: { at: number; t: number; span: number }[], width: number, measure: Measure, env: TextEnv, gap: number, now?: number) {
  if (!buckets.length || buckets.some(bucket => bucket.span < 82_800_000)) return undefined
  const named = (options: Intl.DateTimeFormatOptions) => {
    const format = formatter('bucket|' + JSON.stringify(options) + env.locale + env.timeZone, () => new Intl.DateTimeFormat(env.locale, { timeZone: env.timeZone, ...options }))
    // A bucket names the day it ends on, so a rolling day that reaches now is today and a midnight-aligned day is itself.
    return (t: number, span = 86_400_000) => format.format(t + span - 1)
  }
  if (buckets.length <= maxTicks) for (const options of dayFormats) {
    const name = named(options)
    const reachesNow = (t: number, span: number) => now !== undefined && t <= now && now < t + span + 1000
    const text = options.weekday === 'short' && !options.day ? (t: number, span = 86_400_000) => reachesNow(t, span) ? today(env.locale) : name(t, span) : name
    const labels = place(buckets.map(bucket => ({ x: bucket.at, text: name(bucket.t, bucket.span) })), width, measure, gap)
    if (labels) return { labels, text }
  }
  const text = named({ day: 'numeric' })
  const shown = buckets.filter((_, i) => i % 7 === 0 || i === buckets.length - 1)
  // The last sits at the end; a weekly label that would crowd it gives way.
  const items = shown.map(bucket => ({ x: bucket.at, text: text(bucket.t, bucket.span) }))
  for (let drop = 0; drop <= 1 && items.length > 1; drop++) {
    const labels = place(drop ? [...items.slice(0, -2), items.at(-1)!] : items, width, measure, gap)
    if (labels) return { labels, text }
  }
  return undefined
}

/**
 * Category labels centred on their bands (HAK-484). When they collide, every second, third… label is shown, always
 * keeping the last (usually the current item); if even two collide, none.
 */
export function chooseCategoryLabels(categories: { at: number; text: string }[], width: number, measure: Measure, gap: number): TickLabel[] {
  const count = categories.length
  for (let every = 1; every <= Math.max(1, count); every++) {
    const shown = categories.filter((_, i) => (count - 1 - i) % every === 0).map(({ at, text }) => ({ x: at, text }))
    if (shown.length > maxTicks) continue
    const placed = place(shown, width, measure, gap)
    if (placed) return placed
  }
  return []
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The chart in words, outside the decorative SVG: what it measures, over which range, in which unit, the latest value and
 * extrema or subtotal, unknown time, freshness and anything ongoing. Example: "Front door, last 6 hours, one confirmed
 * opening, still open at 10:09, one hour unknown."
 */
export function describeChart(chart: WidgetDrawnChart, sources: Record<string, DescribedSource>, now: number, env: TextEnv) {
  const entries = Object.entries(sources)
  const first = entries[0]?.[1]
  if (!first?.report) return first?.items ? describeItems(chart, sources, env) : first ? `${first.label}, unavailable.` : 'Chart unavailable.'
  const unit = (source: DescribedSource) => source.unit ?? source.report?.unit ?? ''
  const value = (source: DescribedSource, v: number) => {
    const u = unit(source)
    return formatNumber(v, Math.min(2, (String(v).split('.')[1] ?? '').length), env) + (u && u !== 'state' ? (u === '°C' || u === '°F' || u === '%' ? '' : ' ') + u : '')
  }
  const parts: string[] = [first.label, windowPhrase(first.report, env)]
  const unknown = (source: DescribedSource) => {
    const summary = summarizeHistory(source.report!, now)
    return summary.unknownMs ? duration(summary.unknownMs) + ' unknown' : undefined
  }
  if (chart.summary === 'compare') {
    for (const [name, source] of entries) {
      if (!source.report) { parts.push(`${capital(name)} unavailable`); continue }
      const summary = summarizeHistory(source.report, now)
      const missing = unknown(source)
      parts.push(`${capital(name)} ${summary.latest ? 'latest ' + value(source, summary.latest.value) : 'no readings'}${missing ? ' (' + missing + ')' : ''}`)
    }
  } else {
    const summary = summarizeHistory(first.report, now)
    if (chart.summary === 'sum') {
      const last = 'buckets' in first.report ? first.report.buckets.at(-1) : undefined
      parts.push(`${value(first, Math.round((summary.knownTotal ?? 0) * 100) / 100)} ${summary.complete ? 'in total' : 'known'}`)
      if (last && 'partial' in last && last.partial) parts.push('current period partial')
    } else if (chart.summary === 'transitions') {
      parts.push(summary.openings === 0 ? 'no confirmed openings' : plural(summary.openings ?? 0, 'confirmed opening', 'confirmed openings'))
      if (summary.ongoing) parts.push('still open at ' + clockText(Math.min(historyTime(first.report.asOf)!, now), env))
    } else if (!summary.latest) parts.push('no readings')
    else {
      parts.push('latest ' + value(first, summary.latest.value))
      if (chart.summary === 'extrema' && summary.min && summary.max) parts.push(`low ${value(first, summary.min.value)}, high ${value(first, summary.max.value)}`)
    }
    const missing = unknown(first)
    if (missing) parts.push(missing)
  }
  if (!historyFresh(first.report, now)) parts.push('last updated ' + clockText(historyTime(first.report.asOf)!, env) + ', stale')
  return parts.join(', ') + '.'
}

/**
 * A chart of a plain list in words: each category bar's name and value, or each part and the total, for example "Power
 * now, Aircon 1.2 kW, Kitchen 0.62 kW, total 1.82 kW." At most eight items are named. A line over time, such as a
 * forecast, says when it is lowest and highest: "Home, low 25° at 03:00, high 31° at 14:00."
 */
function describeItems(chart: WidgetDrawnChart, sources: Record<string, DescribedSource>, env: TextEnv) {
  const mark = chart.marks.find(item => item.type === 'parts' || (item.type === 'bar' && chart.scales.x?.kind === 'category'))
  const source = mark && 'source' in mark ? sources[mark.source] : Object.values(sources)[0]
  const label = source?.label ?? Object.values(sources)[0]?.label ?? 'Chart'
  const line = chart.marks.find(item => item.type === 'line')
  if (!mark && line && chart.scales.x?.kind === 'time' && chart.summary === 'extrema') {
    const unit = chart.scales.y?.kind === 'linear' ? chart.scales.y.unit ?? '' : ''
    const points = (sources[line.source]?.items ?? []).flatMap(item => {
      const v = item[line.y], t = Date.parse(String(item[line.x]))
      return typeof v === 'number' && Number.isFinite(v) && Number.isFinite(t) ? [{ v, t }] : []
    })
    if (!points.length) return `${label}, no readings.`
    const say = (name: string, { v, t }: { v: number; t: number }) => `${name} ${formatNumber(v, Math.min(2, (String(v).split('.')[1] ?? '').length), env)}${unit && !/^[°%]/.test(unit) ? ' ' : ''}${unit} at ${clockText(t, env)}`
    return `${label}, ${say('low', points.reduce((a, b) => b.v < a.v ? b : a))}, ${say('high', points.reduce((a, b) => b.v > a.v ? b : a))}.`
  }
  if (!mark || !source?.items) return label + '.'
  const read = (item: Record<string, unknown>, field: string) => field.split('.').reduce<unknown>((value, part) => value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined, item)
  const linear = chart.scales.y?.kind === 'linear' ? chart.scales.y.unit : undefined
  const words = (item: Record<string, unknown>, v: number) => {
    const unit = mark.type === 'parts' ? (mark.center?.unit ?? (typeof item.unit === 'string' ? item.unit : '')) : linear ?? (typeof item.unit === 'string' ? item.unit : '')
    return formatNumber(v, Math.min(2, (String(v).split('.')[1] ?? '').length), env) + (unit ? (unit === '°C' || unit === '°F' || unit === '%' ? '' : ' ') + unit : '')
  }
  const parts: string[] = [label]
  let total = 0, last: Record<string, unknown> | undefined
  source.items.forEach((item, i) => {
    const v = read(item, mark.type === 'parts' ? mark.value : (mark as { y: string }).y)
    if (typeof v !== 'number' || !Number.isFinite(v)) return
    total += v; last = item
    if (parts.length > 8) return
    const name = mark.type === 'parts' ? read(item, 'entry.name') ?? String(i + 1) : read(item, (mark as { x: string }).x)
    parts.push(`${String(name)} ${words(item, v)}`)
  })
  if (parts.length === 1) parts.push('no readings')
  else if (mark.type === 'parts' && last) parts.push('total ' + words(last, Math.round(total * 100) / 100))
  return parts.join(', ') + '.'
}

/** A rule label with its value in place of `{value}`: one decimal under 100, whole numbers above (HAK-485). */
export const ruleText = (label: string, value: number, env: TextEnv) =>
  label.replace('{value}', formatNumber(value, Math.abs(value) >= 100 ? 0 : 1, env))

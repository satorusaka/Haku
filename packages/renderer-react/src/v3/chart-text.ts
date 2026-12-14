// Chart chrome and words (HAK-230, Widget Framework doc 17): measured tick ladders, zone-anchored time ticks, the latest
// legend and the accessible description. Pure: text is measured by a function the host supplies.
import { historyFresh, historyTime, summarizeHistory, type HistoryReport, type V3Chart } from '@haku/contracts/v3'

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
function local(time: number, zone: string): Local {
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

function timeText(t: number, interval: number, at: Local, env: TextEnv) {
  // A day boundary on a sub-day ladder names the day; day ladders show weekday and date.
  if (interval >= 1440 || at.minutes === 0 && interval < 1440 && interval >= 360)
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
  for (const interval of timeLadder) {
    const ticks = timeTicks(start, end, interval, env)
    if (ticks.length < 2 || ticks.length > Math.min(maxTicks, width / 8)) continue
    const seen = new Set<string>()
    const items = ticks.map(({ t, local: at }) => {
      let text = timeText(t, interval, at, env)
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
export type DescribedSource = { label: string; report?: HistoryReport; unit?: string }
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
  return 'last ' + duration(span)
}
export const clockText = (t: number, env: TextEnv) => timeText(t, 15, local(t, env.timeZone), env)
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The chart in words, outside the decorative SVG: what it measures, over which range, in which unit, the latest value and
 * extrema or subtotal, unknown time, freshness and anything ongoing. Example: "Front door, last 6 hours, one confirmed
 * opening, still open at 10:09, one hour unknown."
 */
export function describeChart(chart: V3Chart, sources: Record<string, DescribedSource>, now: number, env: TextEnv) {
  const entries = Object.entries(sources)
  const first = entries[0]?.[1]
  if (!first?.report) return first ? `${first.label}, unavailable.` : 'Chart unavailable.'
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

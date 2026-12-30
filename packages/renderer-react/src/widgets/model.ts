import { addDays, clockField, conditionMatches, formatDuration, pinRank, sunField, widgetDefaultPage, widgetLayoutFor, widgetPageSize, historyCapabilityKind, historyTime, sceneSystemPaints, type ResolvedComplication, type WidgetExpr, type WidgetManifest, type WidgetNode, type WidgetPolicy, type WidgetRegistry } from '@haku/contracts/widgets'
import type { WidgetPhoto, WidgetPhotoDetails } from './photo.ts'

export interface WidgetEnvironment {
  surface?: 'solid' | 'glass'
  cornerScale?: number
  pitch: number
  orientation: 'portrait' | 'landscape'
  width: number
  height: number
  /** Percentage of reference pitch. Width and height are already zoomed. On a page, the display zoom (doc 32). */
  zoom: number
  /** A page's size class (doc 32), from its width, height and zoom. Tiles leave it out. */
  pageSize?: 'compact' | 'regular' | 'expanded'
  locale: string
  timeZone: string
  hourCycle: 'h12' | 'h23'
  now: number
  /** Optional host-scheduled scene time. `now` stays pinned for ordinary display formatting. */
  sceneNow?: number
  theme: 'light' | 'dark'
  /**
   * What is behind the tiles, for the text of bare ones; default `theme`. `shaded` is a light page background the host
   * darkens: text on it is white with a soft shadow, and the key colour a pale tint.
   */
  backdrop?: 'light' | 'dark' | 'shaded'
  tinted: boolean
  keyColor: string
  font: 'sans' | 'mono'
  lowPower: boolean
  reducedMotion: boolean
  /** The host `$sun` scope (doc 29): the next sunrise and sunset from the household location, null where there is none. */
  sun?: { nextRising: string | null; nextSetting: string | null; rising?: string | null; setting?: string | null }
  direction: 'ltr' | 'rtl'
  firstWeekday: number
  units: 'auto' | 'metric' | 'imperial'
  active: boolean
  /** Set by the renderer while it draws a loading skeleton: state colours (tones, lit, accent) turn neutral. */
  skeleton?: boolean
}

export interface WidgetResource {
  id: string
  label: string
  capability: string
  report: Record<string, unknown> | null
  actions: string[]
  /** `loading`: bound and connected, but no report has arrived yet (doc 30). The host draws a skeleton meanwhile. */
  availability: 'ready' | 'stale' | 'unavailable' | 'loading'
  /** When the host last received data for this binding, as an RFC 3339 instant. History and calendar reports carry their own. */
  asOf?: string
  complete: boolean
  policies?: Record<string, WidgetPolicy[]>
  minIntervalMs?: number
  /** A list input's granted actions by entry key (its resource id, HAK-482). Absent for other inputs. */
  entryActions?: Record<string, string[]>
}

/** `entry`: the key (resource id) of the list input entry whose control sent it (HAK-482). */
export interface WidgetIntent { input: string; action: string; args: Record<string, number | boolean | string>; entry?: string; /** The key of the list row whose button sent it (HAK-616). */ row?: string }
export interface WidgetProps {
  resolveAsset?: (id:unknown)=>string | undefined
  manifest: WidgetManifest
  footprint: string
  resources: Record<string, WidgetResource>
  registry?: WidgetRegistry
  settings?: Record<string, unknown>
  env?: Partial<WidgetEnvironment>
  /** The photo the widget's photos setting shows now (HAK-548), at a size for this tile. */
  photo?: WidgetPhoto
  /** Shows the next of those photos, for a tile whose artwork says `tap: 'next'` (HAK-566). Absent with only one. */
  nextPhoto?: () => void
  /** The photo behind the page, which a widget may caption. */
  backgroundPhoto?: WidgetPhotoDetails
  /** Resolved complications for a page layout's slots (doc 29). An unfilled slot is absent and collapses. */
  complications?: Record<string, ResolvedComplication>
  /** Studio's editing canvas: draw each unfilled slot as an empty target so it can be tapped and filled (HAK-261). */
  slotTargets?: boolean
  /**
   * Set when this Full Page widget shows as a cover (doc 29, HAK-263): the event it shows for, when its time runs out,
   * where the display returns, and how to dismiss it. Slots are not shown on a cover.
   */
  cover?: WidgetCoverContext
  variant?: 'ambient' | 'interactive'
  /**
   * Sends a command. It rejects when the device didn't carry it out; an Error with a `tone` (`warning`, `danger` or
   * `neutral`) names why in its message ("No reply"), which the tile shows as `$status.message` (doc 27).
   */
  onIntent?: (intent: WidgetIntent) => Promise<void>
  /**
   * What tapping an `opensCover` node does: the display gives a function that brings back its cover for `event` when the
   * resource bound to `input` has one it can show again, else undefined (the node is not a button then).
   */
  openCover?: (event: string, input: string) => (() => void) | undefined
}

export interface WidgetCoverContext {
  event: { kind: string; title: string; at: string; source: string }
  /** Epoch ms when the cover closes by itself, or undefined while the occurrence lasts. */
  endsAt?: number
  /** The page the display returns to, for the countdown ("Back to Home in 0:42"). */
  returnTo?: string
  onDismiss?: () => void
}

/** "0:42" from a remaining time in ms, rounded up to the second. */
export function countdownText(remaining: number) {
  const seconds = Math.max(0, Math.ceil(remaining / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

/** Freshness of one input, or of the whole widget, as the host sees it (doc 27). */
export interface WidgetInputStatus { stale: boolean; unavailable: boolean; loading: boolean; asOf?: string }
/** The read-only `$status` scope. The widget fields cover required inputs only; optional inputs never fade the tile. */
export interface WidgetTileStatus extends WidgetInputStatus {
  inputs: Record<string, WidgetInputStatus>
  /** The host's words for the tile's last command that failed ("No reply"), until the tile sends another. */
  message?: string
  /** That failure's tone: `warning`, `danger` or `neutral`. */
  tone?: string
}

const instant = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined

/**
 * Work out each input's status: stale or unavailable as the binding reports it, and a history report past its
 * `freshUntil` also counts as stale. An unbound input has no status here; setup belongs to Studio, not the tile.
 * The widget is stale or unavailable when any required input is, and its `asOf` is the oldest required one.
 */
export function tileStatus(manifest: Pick<WidgetManifest,'inputs'>, resources: Record<string, WidgetResource>, now: number): WidgetTileStatus {
  const status: WidgetTileStatus = { stale: false, unavailable: false, loading: false, inputs: {} }
  let oldest: number | undefined
  for (const [alias, input] of Object.entries(manifest.inputs)) {
    const resource = Object.hasOwn(resources, alias) ? resources[alias] : undefined
    const report = resource?.report
    const asOf = instant(resource?.asOf) ?? instant(report?.asOf)
    const unavailable = resource?.availability === 'unavailable'
    // A list input's entries carry their own freshness (HAK-481); the list as a whole is as the host reports it.
    const expired = !!report && !Array.isArray(report.entries) && Object.hasOwn(historyCapabilityKind, input.capability) && !(now < (historyTime(report.freshUntil) ?? -Infinity))
    const stale = !unavailable && (resource?.availability === 'stale' || expired)
    const loading = resource?.availability === 'loading'
    status.inputs[alias] = { stale, unavailable, loading, ...(asOf ? { asOf } : {}) }
    if (input.optional) continue
    status.stale ||= stale
    status.unavailable ||= unavailable
    status.loading ||= loading
    if (asOf && (oldest === undefined || Date.parse(asOf) < oldest)) { oldest = Date.parse(asOf); status.asOf = asOf }
  }
  return status
}

/**
 * Host motion policy (doc 28): `off` under low power (changes are instant), `reduced` under reduced motion (opacity only,
 * no movement or sweeps), otherwise `full`.
 */
export type WidgetMotionLevel = 'full' | 'reduced' | 'off'
export const motionLevel = (env: Pick<WidgetEnvironment,'lowPower'|'reducedMotion'>): WidgetMotionLevel =>
  env.lowPower ? 'off' : env.reducedMotion ? 'reduced' : 'full'

/**
 * What the tile is painted with: the artwork, the brand colour (an artwork's colour, a condition tint, a brand layout), or
 * the theme surface. Tinted appearance keeps every tile on the theme surface washed with the key, so brand there is the
 * surface: brand paint means white ink, which on a light tinted tile was white on white (Forecast's rain chance and bars).
 */
export function tilePaint(options: { artwork?: { image?: unknown; scrim?: unknown }; conditionTint?: string; surface?: 'brand'; tinted: boolean }): 'artwork' | 'brand' | undefined {
  if (options.artwork?.image || options.artwork?.scrim) return 'artwork'
  const brand = options.artwork || options.conditionTint || options.surface === 'brand'
  return brand && !options.tinted ? 'brand' : undefined
}

/** The page a host draws when it gives no size: the iPad's 1180 × 820 at 100% (doc 32). */
export const defaultPage = widgetDefaultPage

/**
 * The layout for a footprint. A page picks the layout for its size class and orientation (doc 32, widgetLayoutFor).
 */
export function layoutFor(manifest: WidgetManifest, footprint: string, orientation: 'landscape' | 'portrait' = 'landscape',
  size: WidgetEnvironment['pageSize'] = 'regular') {
  return widgetLayoutFor(manifest.layouts, footprint, orientation, size)
}

export function environment(footprint: string, supplied?: Partial<WidgetEnvironment>): WidgetEnvironment {
  const pitch = 80 * (supplied?.zoom ?? 100) / 100
  if (footprint === 'page') {
    // A page fills the display's safe area, which the host supplies as width and height, at real size: its zoom is the
    // display zoom alone, and its size class picks the layout (doc 32).
    const width = supplied?.width ?? defaultPage.width, height = supplied?.height ?? defaultPage.height
    return environment('1x1', { orientation: width >= height ? 'landscape' : 'portrait', ...supplied, width, height,
      pageSize: widgetPageSize(width, height, supplied?.zoom ?? 100) })
  }
  const [cols = 1, rows = 1] = footprint.split('x').map(Number)
  return Object.freeze({
    pitch, orientation:'landscape' as const,
    width: cols * pitch, height: rows * pitch, zoom: 100,
    locale: 'en-GB', timeZone: 'UTC', hourCycle: 'h23', now: Date.now(),
    theme: 'dark', tinted: false, keyColor: '#58dec8', font: 'sans',
    lowPower: false, reducedMotion: false, direction: 'ltr', firstWeekday: 1, units: 'auto',
    active: true, ...supplied,
  } as WidgetEnvironment)
}

/** Resolve named manifest palette paints for scene marks without changing semantic system paints. */
export function scenePaletteColors(palette:WidgetManifest['palette'],theme:'light'|'dark',tinted:boolean,keyColor:string):Record<string,string> {
  const system=new Set<string>(sceneSystemPaints)
  return Object.fromEntries(Object.entries(palette??{})
    .filter(([name])=>!system.has(name))
    .map(([name,colors])=>[name,tinted&&colors.tinted==='key'?keyColor:colors[theme]]))
}

/**
 * Whether a page shows text right on its background: a Full Page, or a placed widget with its background off. A Full
 * Page widget that brings its own background isn't asked: the host draws that instead (widgetBackground).
 */
export function showsTextOnBackground(page: { fullPage?: unknown; widgets: readonly { id: string; definitionId: string; settings?: Record<string, unknown> }[] },
  placements: readonly { instanceId: string }[] | undefined, manifestOf: (definitionId: string) => Pick<WidgetManifest,'settings'> | undefined): boolean {
  if (page.fullPage) return true
  const placed = new Set(placements?.map(placement => placement.instanceId))
  return page.widgets.some(widget => {
    const manifest = placed.has(widget.id) ? manifestOf(widget.definitionId) : undefined
    return !!manifest && !showsBackground(manifest, widget.settings)
  })
}

/** Whether the tile draws its surface: true unless the package declares a background setting that is off. */
export function showsBackground(manifest: Pick<WidgetManifest,'settings'>, settings: Record<string, unknown> = {}): boolean {
  const entry = Object.entries(manifest.settings).find(([, setting]) => setting.kind === 'background')
  if (!entry) return true
  const value = Object.hasOwn(settings, entry[0]) ? settings[entry[0]] : entry[1].default
  return typeof value === 'boolean' ? value : entry[1].default !== false
}

/**
 * The hour cycle this widget's clock uses (ADR-040, HAK-354): its `hourCycle` setting when that picks 24-hour or 12-hour,
 * otherwise the household's.
 */
export function widgetHourCycle(manifest: Pick<WidgetManifest,'settings'>, settings: Record<string, unknown> = {}, household: 'h12' | 'h23' = 'h23'): 'h12' | 'h23' {
  const entry = Object.entries(manifest.settings).find(([, setting]) => setting.kind === 'hourCycle')
  if (!entry) return household
  const value = Object.hasOwn(settings, entry[0]) ? settings[entry[0]] : entry[1].default
  return value === 'h12' || value === 'h23' ? value : household
}

export type Scope = Record<string, unknown>

type ClockScan = { demand: 'minute' | 'midnight' | undefined; caption: boolean }
const firmer = (a: ClockScan['demand'], b: ClockScan['demand']) => a === 'minute' || b === 'minute' ? 'minute' : a ?? b

function scanSceneClock(value:unknown):ClockScan {
  if (!value||typeof value!=='object') return {demand:undefined,caption:false}
  if (Array.isArray(value)) {
    let found:ClockScan={demand:undefined,caption:false}
    for (const item of value) {
      const next=scanSceneClock(item)
      found={demand:firmer(found.demand,next.demand),caption:found.caption||next.caption}
      if(found.demand==='minute'&&found.caption) break
    }
    return found
  }
  const record=value as Record<string,unknown>
  let demand:ClockScan['demand']=record.type==='scene'&&record.cadence==='minute' ? 'minute' : undefined
  let caption=record.type==='text'&&!!record.text&&typeof record.text==='object'&&(record.text as {ref?:unknown}).ref==='$clock.shortTime'
  // Each field says how often it changes; an unknown $clock field is treated as minute so it never goes stale.
  if (typeof record.ref==='string'&&record.ref.startsWith('$clock.')) demand=firmer(demand,clockField(record.ref)?.cadence ?? 'minute')
  // A condition on the next few days changes with the date (HAK-736).
  if (record.days!==undefined&&record.field!==undefined) demand=firmer(demand,'midnight')
  // HAK-302: daylight and the countdown to the next sunrise or sunset change with the clock too.
  if (typeof record.ref==='string'&&record.ref.startsWith('$sun.')) demand=firmer(demand,sunField(record.ref)?.cadence ?? 'minute')
  for (const child of Object.values(record)) {
    const found=scanSceneClock(child)
    demand=firmer(demand,found.demand)
    caption ||= found.caption
    if(demand==='minute'&&caption) break
  }
  return {demand,caption}
}

/**
 * Demand signal for host clock scheduling. Uses only the selected layout/variant. `minute` re-renders on every minute
 * boundary; `midnight` (only date fields such as day, month or week) once a day, at local midnight.
 */
export function sceneClockDemand(manifest:WidgetManifest,footprint:string,variant:'ambient'|'interactive'='interactive',orientation?:'landscape'|'portrait',size?:WidgetEnvironment['pageSize']):'minute'|'midnight'|undefined {
  const layout=layoutFor(manifest,footprint,orientation,size)
  const root=layout?.[variant]??layout?.root
  if (!root) return
  return scanSceneClock(root).demand
}

export function sceneClockCaption(manifest:WidgetManifest,footprint:string,variant:'ambient'|'interactive'='interactive',orientation?:'landscape'|'portrait',size?:WidgetEnvironment['pageSize']):boolean {
  const layout=layoutFor(manifest,footprint,orientation,size)
  const root=layout?.[variant]??layout?.root
  return root ? scanSceneClock(root).caption : false
}
export function read(expr: WidgetExpr | undefined, scope: Scope): unknown {
  if (typeof expr !== 'object') return expr
  let value: unknown = scope
  for (const key of expr.ref.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined
    value = (value as Scope)[key]
  }
  return value
}

const zones = new Map<string, boolean>()
function known(zone: string) {
  let valid = zones.get(zone)
  if (valid === undefined) {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); valid = true } catch { valid = false }
    zones.set(zone, valid)
  }
  return valid
}
/** The environment a source's times read in: the report's own `timeZone` when it names one, such as a forecast elsewhere. */
export function zoned(expr: WidgetExpr | undefined, scope: Scope, env: WidgetEnvironment): WidgetEnvironment {
  if (typeof expr !== 'object') return env
  const alias = expr.ref.split('.')[0]!
  const zone = alias === '$item' ? scope.$zone : (scope[alias] as { timeZone?: unknown } | null | undefined)?.timeZone
  return typeof zone === 'string' && zone !== env.timeZone && known(zone) ? { ...env, timeZone: zone } : env
}
/** The scope a list's items draw in: it remembers the time zone of the report they came from. */
export function itemScope(source: WidgetExpr, scope: Scope): Scope {
  const alias = typeof source === 'object' ? source.ref.split('.')[0]! : ''
  return alias === '$item' ? scope : { ...scope, $zone: (scope[alias] as { timeZone?: unknown } | null | undefined)?.timeZone }
}

/** "2 more" in the household's language. */
export const moreText = (count: number, locale: string) => locale.startsWith('ja') ? 'ほか' + count + '件' : count + ' more'
/** What the line for the items left out reads (HAK-706): the host's words, how many and the items themselves. */
export const restOf = (items: unknown[], env: WidgetEnvironment, today: string | undefined, timeZone: unknown) =>
  ({ today, timeZone, text: moreText(items.length, env.locale), remaining: items.length, rest: items })

const civilDate = /^\d{4}-\d{2}-\d{2}$/
export function localDay(value:number|string, env:WidgetEnvironment): string | undefined {
  if (typeof value === 'string' && civilDate.test(value)) return value
  const time = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(time)) return
  return new Intl.DateTimeFormat('en-CA',{timeZone:env.timeZone}).format(time)
}

function relativeDay(value:string, env:WidgetEnvironment) {
  const date = localDay(value,env)
  const today = localDay(env.now,env)
  if (!date || !today) return
  // Compare civil dates in UTC to keep labels correct across offset changes.
  const difference = (Date.parse(date)-Date.parse(today))/86400000
  return difference >= -1 && difference <= 1
    ? new Intl.RelativeTimeFormat(env.locale,{numeric:'auto'}).format(difference,'day')
    : new Intl.DateTimeFormat(env.locale,{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'}).format(Date.parse(date))
}

/** A duration's whole minutes, rounded down and never below 0, as a departure board counts: to or from an instant, or of a length in seconds. */
function durationMinutes(node: Extract<WidgetNode,{ type:'value' }>, value: unknown, now: number) {
  const instant = typeof value === 'string' ? Date.parse(value) : NaN
  const length = node.direction === 'until' ? instant - now : node.direction === 'since' ? now - instant : typeof value === 'number' ? value * 1000 : NaN
  return Number.isFinite(length) ? Math.max(0, Math.floor(length / 60000)) : undefined
}

/** A value node's reading: its bound value, or a duration's whole minutes. */
export function valueOf(node: Extract<WidgetNode,{ type:'value' }>, scope: Scope, env: WidgetEnvironment) {
  const value = read(node.value, scope)
  if (node.magnitude && typeof value === 'number') return Math.abs(value)
  return node.format === 'duration' ? durationMinutes(node, value, env.now) : value
}

/** A number that rounds to zero as zero, so -0.4 reads 0 and never -0. Intl shows up to 3 digits by default. */
const unsignedZero = (value: number, digits = 3) => Number(value.toFixed(digits)) === 0 ? 0 : value

export function formatValue(node: Extract<WidgetNode,{ type:'value' }>, scope: Scope, host: WidgetEnvironment) {
  const env = zoned(node.value, scope, host)
  const value = valueOf(node, scope, env)
  const fallback = node.fallback ?? '—'
  if (value == null) return fallback
  if (typeof value==='boolean') return (value ? node.words?.on : node.words?.off) ?? String(value)
  if (value===0 && node.words?.zero!==undefined) return node.words.zero
  if (node.format === 'duration' && node.style !== 'minutes') return formatDuration(Number(value), env.locale, node.style)
  if (node.format === 'hour' || node.format === 'hourOfDay' || node.format === 'weekday') {
    // v2's forecast formats (HAK-313): the bare hour (08), the hour on the household's clock (08:00 or 8 AM), the short day.
    const instant = Date.parse(String(value))
    if (!Number.isFinite(instant)) return fallback
    if (node.format === 'weekday') return new Intl.DateTimeFormat(env.locale,{timeZone:env.timeZone,weekday:'short'}).format(instant)
    const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:env.timeZone,hour:'2-digit',hourCycle:'h23'}).format(instant)) % 24
    const twelve = env.hourCycle === 'h12'
    if (node.format === 'hour') return String(twelve ? hour % 12 || 12 : hour).padStart(2,'0')
    if (!twelve) return String(hour).padStart(2,'0')+':00'
    return padded(new Intl.DateTimeFormat(env.locale,{timeZone:env.timeZone,hour:'numeric',hourCycle:env.hourCycle}).format(instant),node.pad)
  }
  if (node.format === 'day' || node.format === 'relativeDay' || node.format === 'time' || node.format === 'relativeTime') {
    const stamp = String(value)
    if (node.format === 'relativeDay') return relativeDay(stamp,env) ?? fallback
    const instant = Date.parse(stamp)
    if (!Number.isFinite(instant)) return fallback
    if (node.format === 'day') {
      return new Intl.DateTimeFormat(env.locale,{timeZone:civilDate.test(stamp) ? 'UTC' : env.timeZone,
        weekday:'short',month:'short',day:'numeric'}).format(instant)
    }
    const allDay = read(node.allDay,scope)
    const clock = allDay ? (env.locale.startsWith('ja') ? '終日' : 'All day')
      : new Intl.DateTimeFormat(env.locale,{timeZone:env.timeZone,hour:env.hourCycle==='h23' ? '2-digit' : 'numeric',minute:'2-digit',hourCycle:env.hourCycle}).format(instant)
    if (node.format === 'time') return clock
    const relative = relativeDay(stamp,env)
    return relative ? relative[0]!.toLocaleUpperCase(env.locale)+relative.slice(1)+' '+clock : fallback
  }
  const requested = node.format === 'duration' ? 0 : read(node.digits, scope)
  const precision = read(node.fallbackDigits, scope)
  const digits = requested === -1 ? precision ?? 1 : requested ?? precision
  const format = typeof digits === 'number' && Number.isInteger(digits) && digits >= 0 && digits <= 20
    ? { minimumFractionDigits: digits, maximumFractionDigits: digits } : {}
  const text = padded(typeof value === 'number' ? new Intl.NumberFormat(env.locale, format).format(unsignedZero(value, format.maximumFractionDigits)) : String(value),node.pad)
  const unit = read(node.unit, scope)
  return typeof unit === 'string' && unit ? text + (unit === '%' || unit === '°' ? '' : ' ') + unit : text
}

/** pad 2 puts a figure space before a one-digit number at the start of the text (7 → " 7", "8 AM" → " 8 AM"), as v2. */
function padded(text: string, pad: 2 | undefined) {
  return pad === 2 && /^\d(?!\d)/.test(text) ? '\u2007'+text : text
}

/** Heights include their internal spacing. A group starts with its first row. */
export function fitPrefix(heights: number[], available: number, footer: number, total = heights.length, complete = true) {
  const sums = [0]
  for (const height of heights) sums.push(sums[sums.length - 1]! + height)
  for (let count = heights.length; count >= 0; count--) {
    const more = total > count || !complete
    if (sums[count]! + (more ? footer : 0) <= available) {
      return { count, remaining: complete ? total - count : null, overflow: false }
    }
  }
  return { count: 0, remaining: null, overflow: true }
}

/** How many equal columns of at least `minimum` px fit in `width` with `gap` between them: at least one. */
export function columnCount(width:number, minimum:number, gap:number, limit:number) {
  return Math.max(1, Math.min(limit, Math.floor((width + gap) / (minimum + gap))))
}

type Timed = { sortDay: string | undefined; time: number }
const byTime = (a: Timed, b: Timed) => (a.sortDay ?? '').localeCompare(b.sortDay ?? '') || a.time-b.time

/** Gives each row `$list.marked` (HAK-705): true for the first one, in the list's order, that `mark` matches and any at the same time. */
function marked(rows: Scope[], node: Extract<WidgetNode,{type:'fitList'}>, env: WidgetEnvironment): Scope[] {
  const matching = rows.filter(row => conditionMatches(node.mark, row)).map(row => {
    const stamp = read(node.sortBy ?? node.groupBy,row)
    return { row, whole: typeof stamp === 'string' && civilDate.test(stamp),
      sortDay: typeof stamp === 'string' ? localDay(stamp,env) : undefined, time: typeof stamp === 'string' ? Date.parse(stamp) : NaN }
  })
  if (matching.every(item => Number.isFinite(item.time))) matching.sort(byTime)
  const first = matching[0]
  const chosen = new Set(matching.filter(item => item === first || item.time === first!.time && item.whole === first!.whole).map(item => item.row))
  return rows.map(row => ({ ...row, $list: { ...(row.$list as Scope | undefined), marked: chosen.has(row) } }))
}

export function entries(node: Extract<WidgetNode,{type:'fitList'}>, scope: Scope, env: WidgetEnvironment) {
  const values = read(node.source, scope)
  if (!Array.isArray(values)) return []
  const today = localDay(env.now,env)!
  // HAK-354: the next `days` days only, counting a row under way as today's; 0 keeps every day.
  const days = typeof node.days === 'number' ? node.days : read(node.days,scope)
  const until = typeof days === 'number' && Number.isInteger(days) && days > 0 ? addDays(today,days) : undefined
  const candidates = values.map(($item, $index): Scope => ({ ...scope, $item, $index })).filter(row => !node.where || read(node.where, row) === true)
  const kept = candidates
    .filter(row => {
      if (!until) return true
      const stamp = read(node.sortBy ?? node.groupBy,row)
      const day = typeof stamp === 'string' ? localDay(stamp,env) : undefined
      return !day || day < until
    })
    .filter(row => {
      if (!node.end) return true
      const end = String(read(node.end,row))
      return civilDate.test(end) ? end>today : Date.parse(end)>env.now
    })
  const rows = (node.mark ? marked(kept,node,env) : kept)
    .filter(row => !node.filter || conditionMatches(node.filter, row))
    .map(row => {
      const group = read(node.groupBy,row)
      const stamp = read(node.sortBy ?? node.groupBy,row)
      const day = typeof group === 'string' ? localDay(group,env) : undefined
      const key = day && node.leading && node.end && day<today ? today : day ?? group
      return {
        row:{...row,$group:{key}} as Scope,
        key,
        sortDay:typeof stamp === 'string' ? localDay(stamp,env) : undefined,
        time:typeof stamp === 'string' ? Date.parse(stamp) : NaN,
      }
    })
  if (rows.every(item => Number.isFinite(item.time))) rows.sort(byTime)
  // Pinned rows (HAK-346) come first, each part keeping its order.
  // Pinned by an `among` list, they follow the list's order (HAK-388).
  const pinned = node.pin ? rows.filter(item => conditionMatches(node.pin, item.row))
    .map((item, index) => ({ item, index, rank: pinRank(node.pin, item.row) })).sort((a, b) => a.rank - b.rank || a.index - b.index).map(entry => entry.item) : []
  const ordered = node.pin ? [...pinned, ...rows.filter(item => !conditionMatches(node.pin, item.row))] : rows
  return ordered.map(({row,key},i)=>({
    row,key,heading:node.groupBy !== undefined && (i===0 || ordered[i-1]?.key!==key),
  }))
}

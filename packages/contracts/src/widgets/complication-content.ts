// What a face receives for a slot (doc 29). The host resolves a complication's content from its own inputs and hands the
// face plain text and an icon, so a face never sees the inputs.
import { isIconName } from '../icons.ts'
import type { ComplicationIcon, ComplicationManifest, ComplicationText, WidgetRef, WidgetRegistry, WidgetTextPart } from './types.ts'
import { conditionMatches, readBinding, zoneOf } from './bindings.ts'
import { isoWeek } from './clock.ts'
import { characters, complicationClockFields, complicationDigits, complicationField, complicationLimits, digitsAtMost, isCuttable, numberWidth, optionSetting, partWidths } from './complication.ts'
import { formatDuration } from './duration.ts'
import { mappedIcon, weatherConditionIcons } from './forecast.ts'
import { previewData, previewInstant, validZone } from './preview.ts'
import { localDate, type WidgetHostSun } from './sun.ts'

/** How the host formats complication text: the display's locale, zone and 12/24-hour choice. */
export type ComplicationFormat = { locale: string; timeZone: string; hourCycle: 'h12' | 'h23' }
/** What a complication reads: each input's report, or null while it has none, its settings and the household's sun. */
export type ComplicationSource = {
  reports: Readonly<Record<string, Record<string, unknown> | null | undefined>>
  settings?: Readonly<Record<string, unknown>>
  sun?: WidgetHostSun | null
}
/** What a face receives for a slot. A face never sees the complication's inputs. */
export type ResolvedComplication = {
  shape: 'inline' | 'text'
  icon?: string
  text: string
  label?: string
  spoken: string
  short: string
  /** True when a binding had no value: the face shows `short` with the doc 27 fade. */
  unavailable: boolean
}

type Scope = Record<string, unknown>
const day = /^\d{4}-\d{2}-\d{2}$/

function clockScope(now: Date, { locale, timeZone, hourCycle }: ComplicationFormat): Record<keyof typeof complicationClockFields, unknown> {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(now)
  const today = localDate(now.getTime(), timeZone)
  const [year, month, date] = today.split('-').map(Number) as [number, number, number]
  return {
    shortTime: part({ hour: 'numeric', minute: '2-digit', hourCycle }),
    hour: Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now)),
    weekday: part({ weekday: 'short' }), weekdayLong: part({ weekday: 'long' }),
    day: date, monthShort: part({ month: 'short' }), monthLong: part({ month: 'long' }), year,
    weekNumber: isoWeek(year, month, date).week, dayOfYear: (Date.UTC(year, month - 1, date) - Date.UTC(year, 0, 0)) / 86_400_000,
    now: now.toISOString(), today,
  }
}

/** What the content reads, as a widget's scope, with each pick found. */
function scopeOf(manifest: ComplicationManifest, source: ComplicationSource, now: Date, format: ComplicationFormat): Scope {
  const scope: Scope = {
    ...Object.fromEntries(Object.keys(manifest.inputs).map(alias => [alias, source.reports[alias] ?? undefined])),
    $settings: Object.fromEntries(Object.entries(manifest.settings).map(([key, setting]) => [key, source.settings?.[key] ?? setting.default])),
    $sun: source.sun ?? undefined, $clock: clockScope(now, format), $env: { timeZone: format.timeZone },
  }
  scope.$pick = Object.fromEntries(Object.entries(manifest.picks ?? {}).flatMap(([name, { from, where }]) => {
    const list = readBinding(from, scope)
    if (!Array.isArray(list)) return []
    const timeZone = zoneOf(from, scope)
    const found = list.filter(item => conditionMatches(where, { ...scope, $item: item, $zone: timeZone }))
    return [[name, { item: found[0], count: found.length, timeZone }]]
  }))
  return scope
}

/** The text of a formatted part, or undefined without a value. */
function formatted(part: Exclude<WidgetTextPart, string | WidgetRef | { when: unknown }>, manifest: ComplicationManifest, scope: Scope, now: Date, format: ComplicationFormat): string | undefined {
  const value = readBinding(part.value, scope)
  const { locale, hourCycle } = format
  if (part.format === 'option') return optionSetting(manifest, part.value.ref)?.options.find(option => option.value === value)?.label
  if (part.format === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return
    const asked = readBinding(part.digits ?? 0, scope)
    const most = typeof asked === 'number' ? Math.min(asked, complicationDigits) : 1
    // A number that rounds to zero is 0, never -0.
    return new Intl.NumberFormat(locale, { minimumFractionDigits: typeof asked === 'number' ? most : 0, maximumFractionDigits: most })
      .format(Number(value.toFixed(most)) === 0 ? 0 : value)
  }
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return
  const home = zoneOf(part.value, scope) ?? format.timeZone
  if (part.format === 'until') {
    const at = day.test(value) ? previewInstant(value + 'T00:00:00', home) : Date.parse(value)
    const minutes = Math.max(0, Math.floor((at - now.getTime()) / 60_000))
    return minutes === 0 && part.zero !== undefined ? part.zero : formatDuration(minutes, locale, part.style)
  }
  // A whole day has no time of its own, and is the same day everywhere.
  if (day.test(value) && part.format === 'time') return
  const asked = part.zone === undefined ? home : typeof part.zone === 'string' ? part.zone : readBinding(part.zone, scope)
  const timeZone = day.test(value) ? 'UTC' : asked
  if (typeof timeZone !== 'string' || !validZone(timeZone)) return
  const options: Intl.DateTimeFormatOptions = part.format === 'time' ? { hour: 'numeric', minute: '2-digit', hourCycle }
    : part.format === 'weekday' ? { weekday: 'short' } : part.format === 'day' ? { day: 'numeric' } : { month: 'short' }
  return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(Date.parse(value))
}

/** A piece of text; a cuttable one gives way when the whole is too long. */
type Piece = { text: string; cut?: boolean }

/** Joins the pieces. Over the limit, the longest cuttable text is shortened first, so that numbers and fixed words stay. */
function fit(pieces: Piece[], limit: number): string {
  const all = pieces.map(piece => ({ ...piece }))
  const length = () => all.reduce((total, piece) => total + characters(piece.text), 0)
  for (let over = length() - limit; over > 0; over = length() - limit) {
    const longest = all.filter(piece => piece.cut && characters(piece.text) > 1).sort((a, b) => characters(b.text) - characters(a.text))[0]
    if (!longest) break
    longest.text = clip(longest.text, Math.max(1, characters(longest.text) - over))
  }
  return clip(all.map(piece => piece.text).join(''), limit)
}
function clip(text: string, limit: number) {
  const chars = [...text]
  return chars.length <= limit ? text : chars.slice(0, limit - 1).join('').trimEnd() + '…'
}

/** The forms of a complication, from how each text and the icon read. */
function contentOf(manifest: ComplicationManifest, pieces: (parts: ComplicationText) => Piece[], icon: string | undefined): Omit<ResolvedComplication, 'unavailable'> {
  const shape = manifest.shape === 'text' ? 'text' : 'inline'
  const { content } = manifest
  const label = content.label && fit(pieces(content.label), complicationLimits.label).trim()
  return {
    shape, ...(icon ? { icon } : {}), text: fit(pieces(content.text), complicationLimits.text[shape]), ...(label ? { label } : {}),
    spoken: fit(pieces(content.spoken), complicationLimits.spoken),
    // A name the Owner cleared leaves the complication's own.
    short: fit(pieces(content.short), complicationLimits.short).trim() || clip(manifest.title, complicationLimits.short),
  }
}

/**
 * Resolves a complication's content for a face. It is unavailable while an input it needs has no report, or when a text
 * it shows has no value.
 */
export function resolveComplication(manifest: ComplicationManifest, source: ComplicationSource, now: Date, format: ComplicationFormat): ResolvedComplication {
  const scope = scopeOf(manifest, source, now, format)
  let unavailable = Object.entries(manifest.inputs).some(([alias, input]) => !input.optional && !scope[alias])
  const pieces = (parts: ComplicationText): Piece[] => parts.flatMap((part): Piece[] => {
    if (typeof part === 'string') return [{ text: part }]
    if ('when' in part) return pieces(conditionMatches(part.when, scope) ? part.then : part.else ?? [])
    const value = 'ref' in part ? readBinding(part, scope) : formatted(part, manifest, scope, now, format)
    if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) { unavailable = true; return [] }
    return [{ text: String(value), cut: 'ref' in part && typeof value === 'string' && !part.ref.startsWith('$clock.') }]
  })
  const iconOf = (icon: ComplicationIcon | undefined): string | undefined => {
    if (icon === undefined || typeof icon === 'string') return icon
    if ('when' in icon) return iconOf(conditionMatches(icon.when, scope) ? icon.then : icon.else)
    const value = readBinding(icon, scope)
    return icon.map ? mappedIcon(icon.map, value) : isIconName(value) ? value : undefined
  }
  const content = contentOf(manifest, pieces, iconOf(manifest.content.icon))
  return { ...content, unavailable }
}

// Representative widest strings per part, for measuring slots against every complication (doc 29 step 2).
const worstPart = { time: '12:58 pm', weekday: 'Wed', day: '28', month: 'Sept', words: '23 hrs 58 mins', largest: '358 days' } as const satisfies Record<keyof typeof partWidths, string>
const worstClock: Record<string, string> = { shortTime: '12:58 pm', hour: '23', weekday: 'Wed', weekdayLong: 'Wednesday', day: '28', monthShort: 'Sept', monthLong: 'September',
  year: '2028', weekNumber: '53', dayOfYear: '358' }
/** Stands in for a text of any length, such as an event's title, in everyday letters. */
const worstWords = 'Monday morning management meeting with the whole team about summer plans, then lunch in the garden with everyone who can come'
const longest = (texts: readonly string[]) => texts.reduce((a, b) => characters(b) > characters(a) ? b : a, '')

/**
 * The worst-case content of a complication: every binding replaced by its widest value. Faces measure their slots with
 * this, in both orientations and at 75% and 100% zoom, so a real value never overflows.
 */
export function worstCaseComplication(manifest: ComplicationManifest, registry: WidgetRegistry): ResolvedComplication {
  const field = (ref: string) => {
    const found = complicationField(manifest, registry, ref)
    return 'schema' in found ? found : undefined
  }
  const numeric = (ref: string, digits: number) => {
    const whole = Math.max(1, numberWidth(field(ref)?.schema, digits) - (digits ? digits + 1 : 0))
    return '8'.repeat(whole) + (digits ? '.' + '8'.repeat(digits) : '')
  }
  const pieces = (parts: ComplicationText): Piece[] => parts.flatMap((part): Piece[] => {
    if (typeof part === 'string') return [{ text: part }]
    if ('when' in part) {
      const then = pieces(part.then), other = pieces(part.else ?? [])
      const width = (list: Piece[]) => list.reduce((total, piece) => total + characters(piece.text), 0)
      return width(other) > width(then) ? other : then
    }
    if ('ref' in part) {
      if (part.ref.startsWith('$clock.')) return [{ text: worstClock[part.ref.slice('$clock.'.length)] ?? '' }]
      const found = field(part.ref)
      if (found?.schema.type !== 'string') return [{ text: numeric(part.ref, 0) }]
      return isCuttable(found) ? [{ text: worstWords.slice(0, found.schema.maxLength), cut: true }] : [{ text: longest(found.schema.enum ?? []) }]
    }
    if (part.format === 'option') return [{ text: longest(optionSetting(manifest, part.value.ref)?.options.map(option => option.label) ?? []) }]
    if (part.format === 'number') return [{ text: numeric(part.value.ref, digitsAtMost(part.digits)) }]
    return [{ text: part.format === 'until' ? longest([worstPart[part.style ?? 'words'], part.zero ?? '']) : worstPart[part.format] }]
  })
  // Every icon takes the same room, so any it may draw will do.
  const iconOf = (icon: ComplicationIcon): string => typeof icon === 'string' ? icon : 'when' in icon ? iconOf(icon.then) : icon.map ? weatherConditionIcons.sunny : 'circle'
  return { ...contentOf(manifest, pieces, manifest.content.icon && iconOf(manifest.content.icon)), unavailable: false }
}

/** The complication drawn from its own sample data, or from data made up for its inputs, at the sample's moment. */
export function previewComplication(manifest: ComplicationManifest, registry: WidgetRegistry, format: Pick<ComplicationFormat, 'locale' | 'hourCycle'>): ResolvedComplication {
  const { now, timeZone, reports, settings } = previewData(manifest, '', registry)
  const today = localDate(now, timeZone)
  const at = (days: number, time: string) => new Date(previewInstant(today + 'T' + time, timeZone) + days * 86_400_000)
  const rising = at(0, '06:58:00'), setting = at(0, '19:01:00')
  const sun = {
    rising: rising.toISOString(), setting: setting.toISOString(),
    nextRising: (now < rising.getTime() ? rising : at(1, '06:58:00')).toISOString(), nextSetting: (now < setting.getTime() ? setting : at(1, '19:01:00')).toISOString(),
  }
  return resolveComplication(manifest, { reports, settings, sun }, new Date(now), { ...format, timeZone })
}

// The data a fit check draws a widget with (HAK-295 follow-up): the widget's own preview samples, and the same samples
// with every text field at its longest. Numbers, lists and enums keep their sample values: the longest text is what
// pushes a layout past its tile (a long name in a text setting too), and a number at its schema bound is not a value a sensor reports.
import type { V2ValueSchema } from '@haku/contracts'
import { civilDateOf } from '@haku/contracts/widgets'
import type { WidgetManifest, WidgetPreviewData, WidgetRegistry } from '@haku/contracts/widgets'

export type FitData = 'sample' | 'long'
export const fitData: readonly FitData[] = ['sample', 'long']

/** Text this long fills any line a tile has; longer only costs render time. */
const longest = 120

/** Wide words, so a field at its limit is as wide as text of that length gets, and breaks between words as a name does. */
const wide = (length: number) => 'WWWWWWW '.repeat(Math.ceil(longest / 8)).slice(0, Math.min(length, longest)).trimEnd()

/** Text a person reads: not a time, an id, an icon name, a colour or a link, which the widget parses rather than shows. */
const prose = (value: string) => !/^\d{4}-\d\d-\d\d|^#[0-9a-f]{3,8}$|^[a-z][a-z0-9+.-]*:\/\/|^[a-z0-9_.:-]*$/i.test(value) || /^[A-Z][a-z]+$/.test(value)

/** The sample value with each free-text string at its schema's longest. */
export function lengthen(value: unknown, schema: V2ValueSchema | undefined, key?: string): unknown {
  if (!schema || value === null || value === undefined) return value
  // A unit is a symbol ("°C", "µg/m³"), not text a person reads at length: it keeps its sample.
  if (key === 'unit' || key === 'units') return value
  switch (schema.type) {
    case 'string': return typeof value === 'string' && !schema.enum && prose(value) ? wide(schema.maxLength) : value
    case 'array': return Array.isArray(value) ? value.map(item => lengthen(item, schema.items)) : value
    case 'map': return value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, lengthen(item, schema.values)])) : value
    case 'object': return value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, lengthen(item, schema.properties[key], key)])) : value
    default: return value
  }
}

/** The preview's reports, lengthened for `long`. */
export function fitReports(manifest: WidgetManifest, data: WidgetPreviewData, registry: WidgetRegistry, kind: FitData): WidgetPreviewData {
  if (kind === 'sample') return data
  const reports = Object.fromEntries(Object.entries(data.reports).map(([alias, report]) => {
    const input = Object.hasOwn(manifest.inputs, alias) ? manifest.inputs[alias] : undefined
    const contract = input && Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
    return [alias, lengthen(report, contract?.report as V2ValueSchema | undefined)]
  }))
  return { ...data, reports: reports as WidgetPreviewData['reports'] }
}

/** The resource label a long check uses: the longest a connection may name a resource. */
export const longLabel = wide(longest)

/** What a photo says at its longest. */
export const longPhoto = { takenAt: '2028-09-27T00:00:00', place: longLabel, album: longLabel }

/** A name an Owner types into a text setting: long enough that any one-line name truncates, in words as names are. */
const longName = wide(40)

/** The preview's settings, with every text setting at a long name for `long`. */
export function fitSettings(manifest: WidgetManifest, settings: Record<string, unknown>, kind: FitData): Record<string, unknown> {
  if (kind === 'sample') return settings
  const named = Object.entries(manifest.settings ?? {}).filter(([, declared]) => declared.kind === 'text').map(([key]) => [key, longName])
  return { ...settings, ...Object.fromEntries(named) }
}

/**
 * The date whose words are longest in English: "Wednesday, the twenty-seventh of September". A widget with no inputs reads
 * only the clock, so `long` moves it to this day (same time of day); a widget with inputs keeps the sample's day, which
 * its reports were made for.
 */
const longestDate = Date.UTC(2028, 8, 27)

/** The moment a fit check draws at. */
export function fitNow(manifest: WidgetManifest, now: number, zone: string, kind: FitData): number {
  if (kind === 'sample' || Object.keys(manifest.inputs ?? {}).length) return now
  const day = Date.parse(civilDateOf(now, zone) + 'T00:00:00Z')
  return now + Math.round((longestDate - day) / 86_400_000) * 86_400_000
}

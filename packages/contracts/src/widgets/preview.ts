// Widget previews (doc 30, HAK-278). A package can carry made-up sample data that the catalog, the gallery and the CLI
// draw it with, and that the host redacts into a loading skeleton. Previews never hold the household's real data.
import { widgetFootprintCovers, widgetFootprintKey, isFootprintGroup } from './footprints.ts'
import { photoSelectionSchema } from '../photos.ts'
import { v2ReportValidator, v2SampleValue } from '../v2-capabilities.ts'
import type { WidgetDiagnostic, WidgetManifest, ComplicationManifest, WidgetPreviewDeclaration, WidgetPreviewSample, WidgetRegistry } from './types.ts'
import { validSetting } from './semantics.ts'
import { error, pointerPart } from './wire.ts'
import { checkHistory, historyCapabilityKind, historyRequestFor, type HistoryReport } from './history.ts'
import { addDays, civilDateOf } from './calendar.ts'
import { calendarRangeCapability, checkCalendarRange, type CalendarRangeReport } from './calendar-range.ts'
import { combineList, isListInput, listEntrySchema, listInputLimit, listReport, type WidgetListReport } from './list-input.ts'

/** The moment a preview shows unless it pins its own: 10:09:30 on Saturday 12 December 2026, in UTC. */
export const previewDefaults = { at: '2026-12-12T10:09:30', zone: 'UTC' } as const

const samplePhotos = photoSelectionSchema.parse({ source: { integrationId: '00000000-0000-4000-8000-000000000000', show: 'collections', picks: [{ kind: 'sample', label: 'Photos' }] } })
const civil = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/
export const validZone = (zone: string) => {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true } catch { return false }
}
const offsets = new Map<string, Intl.DateTimeFormat>()
/** Minutes a zone is ahead of UTC at an instant. */
function offsetAt(instant: number, zone: string) {
  let format = offsets.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit' })
    offsets.set(zone, format)
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map(part => [part.type, Number(part.value)]))
  return (Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - Math.floor(instant / 1000) * 1000) / 60_000
}

/**
 * The instant of a local date and time (`YYYY-MM-DDTHH:MM:SS`) in an IANA zone. A time skipped by a clock change resolves
 * or repeats resolves to a neighbouring instant. Throws on a malformed time or an unknown zone.
 */
export function previewInstant(at: string = previewDefaults.at, zone: string = previewDefaults.zone): number {
  const match = civil.exec(at)
  if (!match || !validZone(zone)) throw new RangeError(`Invalid preview moment: ${at} in ${zone}`)
  const [, y, mo, d, h, mi, s] = match.map(Number) as number[]
  const wall = Date.UTC(y!, mo! - 1, d!, h!, mi!, s!)
  let instant = wall - offsetAt(wall, zone) * 60_000
  instant = wall - offsetAt(instant, zone) * 60_000
  return instant
}

const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')
const hours = { '6h': 6, '24h': 24, '7d': 168, localDay: 24, local7d: 168, local14d: 336, localMonth: 744 } as const

/**
 * A sample generated from an input's report contract, for widgets that give none. History and calendar inputs get an
 * empty but valid report at the preview moment, since a guessed series would read as real data.
 */
/** `placed`: where the widget is placed, for the history request it reads there (`historyRequestFor`). */
export function generatedReport(input: WidgetManifest['inputs'][string], alias: string, registry: WidgetRegistry, now: number, zone: string,
  placed: Parameters<typeof historyRequestFor>[1] = {}): Record<string, unknown> | null {
  // A list input (HAK-481) draws two made-up entries of the capability's sample.
  if (isListInput(input)) {
    const one = generatedReport({ ...input, multiple: undefined }, alias, registry, now, zone, placed)
    if (!one) return null
    return combineList(listReport([1, 2].map(n => ({ key: 'preview.' + n, name: alias + ' ' + n, report: one, availability: 'ready' as const }))), input, registry[input.capability]?.report)
  }
  const contract = Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
  if (!contract) return null
  if (Object.hasOwn(historyCapabilityKind, input.capability)) {
    const kind = historyCapabilityKind[input.capability as keyof typeof historyCapabilityKind]
    const history = historyRequestFor(input, placed)
    const window = { start: iso(now - hours[history?.window ?? '6h'] * 3_600_000), end: iso(now) }
    return { kind, metric: alias, unit: '', zone, window, asOf: iso(now), generatedAt: iso(now), freshUntil: iso(now + 300_000), revision: 'preview',
      resolution: history?.resolution ?? 'raw', maxItems: history?.maxItems ?? 1, coverage: [window], gaps: [],
      [kind === 'sample' ? 'samples' : kind === 'state' ? 'intervals' : 'buckets']: [] }
  }
  if (input.capability === calendarRangeCapability) {
    const day = civilDateOf(now, zone)
    const range = { start: addDays(day, -45), end: addDays(day, 75) }
    return { zone, range, coverage: [range], truncated: false, maxItems: input.range?.maxItems ?? 1, asOf: iso(now), calendars: [], events: [] }
  }
  return v2SampleValue(contract.report, alias) as Record<string, unknown>
}

/** What a widget looks like before it is bound: one footprint's sample, its moment and which inputs were generated. */
export type WidgetPreviewData = {
  now: number
  timeZone: string
  settings: Record<string, unknown>
  reports: Record<string, Record<string, unknown> | null>
  /** Inputs that have no author sample and drew a generated one. */
  generated: string[]
}

/** What a preview belongs to: a widget, or a complication, whose sample has no footprints. */
type Previewed = Pick<WidgetManifest | ComplicationManifest, 'inputs' | 'settings' | 'preview'>

/** The sample a footprint draws: the widget's preview, with the footprint's own reports and settings over it. */
export function previewData(manifest: Previewed, footprint: string, registry: WidgetRegistry): WidgetPreviewData {
  const preview: WidgetPreviewDeclaration = manifest.preview ?? {}
  // A placed size takes its own sample, else the sample of the range or list that covers it (doc 36).
  const key = preview.footprints && (Object.hasOwn(preview.footprints, footprint) ? footprint
    : widgetFootprintKey(Object.keys(preview.footprints).filter(key => isFootprintGroup(key)), footprint))
  const own = key ? preview.footprints![key] : undefined
  const timeZone = preview.zone ?? previewDefaults.zone
  const now = previewInstant(preview.at, timeZone)
  const authored = { ...preview.reports, ...own?.reports }
  const generated: string[] = []
  // A photos setting previews as chosen, with the host's sample photo.
  const chosen = Object.fromEntries(Object.entries(manifest.settings).flatMap(([key, setting]) => setting.kind === 'photos' ? [[key, samplePhotos]] : []))
  const settings = { ...chosen, ...preview.settings, ...own?.settings }
  const reports = Object.fromEntries(Object.entries(manifest.inputs).map(([alias, input]) => {
    if (Object.hasOwn(authored, alias)) {
      const report = authored[alias]!
      return [alias, isListInput(input) && Array.isArray(report.entries) ? combineList(report as WidgetListReport, input, registry[input.capability]?.report) : report]
    }
    generated.push(alias)
    return [alias, generatedReport(input, alias, registry, now, timeZone, { footprint, settings, declared: manifest.settings })]
  }))
  return { now, timeZone, reports, generated, settings }
}

function issue(code: string, path: string, expected: string, actual: string, hint: string): WidgetDiagnostic {
  return { ...error(code, path, expected, actual, hint), phase: 'semantic' }
}

/** Check one sample report the way the host checks a real one: the capability schema, then history and calendar rules. */
export function checkSampleReport(capability: string, report: unknown, registry: WidgetRegistry, path: string): WidgetDiagnostic[] {
  const contract = Object.hasOwn(registry, capability) ? registry[capability] : undefined
  if (!contract) return []
  const parsed = v2ReportValidator(contract).safeParse(report)
  if (!parsed.success) return parsed.error.issues.slice(0, 4).map(problem =>
    issue('REPORT_INVALID', path + problem.path.map(key => '/' + pointerPart(key as PropertyKey)).join(''), capability + ' report',
      problem.code, problem.message))
  const checked = Object.hasOwn(historyCapabilityKind, capability) ? checkHistory(report as HistoryReport).issues
    : capability === calendarRangeCapability ? checkCalendarRange(report as CalendarRangeReport).issues : []
  return checked.slice(0, 4).map(problem => issue(problem.code, path + problem.path, capability + ' report', problem.code, problem.message))
}

/**
 * A list input's sample (HAK-481): `{ entries }`, at most the input's limit, each entry an `entry` record and, unless it
 * is unavailable, a valid report of the capability.
 */
function checkListSample(input: WidgetManifest['inputs'][string], report: unknown, registry: WidgetRegistry, path: string): WidgetDiagnostic[] {
  const entries = report && typeof report === 'object' ? (report as { entries?: unknown }).entries : undefined
  if (!Array.isArray(entries) || entries.length > listInputLimit(input))
    return [issue('REPORT_INVALID', path + '/entries', `a list of up to ${listInputLimit(input)} entries`, Array.isArray(entries) ? String(entries.length) : typeof entries,
      'Give a list input\'s sample as { entries: [...] }, one entry per resource.')]
  const meta = v2ReportValidator({ report: { type: 'object', properties: { entry: listEntrySchema(listInputLimit(input)) }, required: ['entry'] }, actions: {} })
  return entries.flatMap((item, index) => {
    const at = path + '/entries/' + index
    const { entry, ...own } = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    const parsed = meta.safeParse({ entry })
    if (!parsed.success) return parsed.error.issues.slice(0, 2).map(problem =>
      issue('REPORT_INVALID', at + problem.path.map(key => '/' + pointerPart(key as PropertyKey)).join(''), 'list entry', problem.code, problem.message))
    return (entry as { availability?: string }).availability === 'unavailable' && !Object.keys(own).length ? [] : checkSampleReport(input.capability, own, registry, at)
  })
}

/** One preview sample's reports and settings, each for a declared input or setting and valid for it. */
export function checkPreviewSample(manifest: Previewed, part: WidgetPreviewSample, base: string, registry: WidgetRegistry): WidgetDiagnostic[] {
  const issues: WidgetDiagnostic[] = []
  for (const [alias, report] of Object.entries(part.reports ?? {})) {
    const path = base + '/reports/' + pointerPart(alias)
    const input = Object.hasOwn(manifest.inputs, alias) ? manifest.inputs[alias] : undefined
    if (!input) issues.push(issue('PREVIEW_UNKNOWN_INPUT', path, 'declared input', alias, 'Give samples only for the widget’s inputs.'))
    else if (isListInput(input)) issues.push(...checkListSample(input, report, registry, path))
    else issues.push(...checkSampleReport(input.capability, report, registry, path))
  }
  for (const [key, value] of Object.entries(part.settings ?? {})) {
    const path = base + '/settings/' + pointerPart(key)
    const declared = Object.hasOwn(manifest.settings, key) ? manifest.settings[key] : undefined
    if (!declared || !validSetting(declared, value)) issues.push(issue('PREVIEW_SETTING', path,
      declared?.kind ?? 'declared setting', typeof value, 'Use a declared setting and one of its allowed values.'))
  }
  return issues
}

/**
 * Structural and semantic checks on a widget's preview: samples only for declared inputs, settings and footprints, each
 * report valid for its capability and each setting in range. An invalid preview fails like an invalid report would.
 */
export function checkPreview(manifest: Previewed & { layouts?: WidgetManifest['layouts'] }, registry: WidgetRegistry): WidgetDiagnostic[] {
  const preview: WidgetPreviewDeclaration | undefined = manifest.preview
  if (!preview) return []
  const issues: WidgetDiagnostic[] = []
  if (preview.at !== undefined && !civil.test(preview.at)) {
    issues.push(issue('PREVIEW_CLOCK', '/preview/at', 'YYYY-MM-DDTHH:MM:SS', preview.at, 'Give a local date and time, such as 2026-12-12T10:09:30.'))
  }
  if (preview.zone !== undefined && !validZone(preview.zone)) {
    issues.push(issue('PREVIEW_CLOCK', '/preview/zone', 'IANA time zone', preview.zone, 'Use a time zone such as Asia/Singapore.'))
  }
  const sample = (part: WidgetPreviewSample, base: string) => issues.push(...checkPreviewSample(manifest, part, base, registry))
  sample(preview, '/preview')
  for (const [footprint, part] of Object.entries(preview.footprints ?? {})) {
    const path = '/preview/footprints/' + pointerPart(footprint)
    if (!manifest.layouts?.some(layout => layout.footprint === footprint || widgetFootprintCovers(layout.footprint, footprint))) {
      issues.push(issue('PREVIEW_FOOTPRINT', path, 'declared footprint', footprint, 'Give a footprint sample only for a declared layout or a size inside one.'))
    } else sample(part, path)
  }
  return issues
}

/**
 * Hints for inputs with no sample at some footprint. The host generates one from the report schema, so these never
 * block publishing (Jimmy, 16 Dec): they nudge the author to write a real preview.
 */
export function previewHints(manifest: WidgetManifest): WidgetDiagnostic[] {
  const missing = new Map<string, string[]>()
  for (const { footprint } of manifest.layouts) {
    const own = manifest.preview?.footprints?.[footprint]?.reports ?? {}
    for (const alias of Object.keys(manifest.inputs)) {
      if (Object.hasOwn(manifest.preview?.reports ?? {}, alias) || Object.hasOwn(own, alias)) continue
      missing.set(alias, [...missing.get(alias) ?? [], footprint])
    }
  }
  return [...missing].map(([alias, footprints]) => ({
    phase: 'presentation', severity: 'warning', code: 'PREVIEW_MISSING', path: '/preview/reports/' + pointerPart(alias),
    expected: 'a sample report', actual: 'missing at ' + footprints.join(', '),
    hint: `Add preview data for ${alias}. Until then the catalog shows a sample generated from its report schema.`,
  }))
}

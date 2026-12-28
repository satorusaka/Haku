// List inputs (HAK-481): an input with `multiple` reads every resource bound to it. Calendar ranges combine into one
// report (HAK-353); every other capability reaches the widget as an ordered list, one entry per bound resource, so a
// widget can repeat over them, chart them, or put a control in each cell (HAK-482).
import type { V2ObjectSchema, V2ValueSchema } from '../v2-capabilities.ts'
import { calendarColors, widgetCombinableCapabilities, type CalendarColor } from './calendar-range.ts'
import type { WidgetCombine, WidgetInputDeclaration, WidgetRegistry } from './types.ts'

/** The most resources a list input takes when it sets no `max`; a list's report schema must be bounded. */
export const widgetListInputCap = 32
/** Each entry's colour: a categorical paint token, by its place in the list unless the Owner picks another. */
export const widgetEntryColors = calendarColors
export type WidgetEntryAvailability = 'ready' | 'stale' | 'unavailable'
/** What the host says about one entry, beside the capability's own report fields. */
export type WidgetListEntryInfo = { key: string; name: string; icon?: string; color: CalendarColor; index: number; availability: WidgetEntryAvailability }
export type WidgetListEntry = Record<string, unknown> & { entry: WidgetListEntryInfo }
/**
 * A list input's report. `mixedUnits` is present (true) when the entries carry a `unit` and not all the same one after
 * the host converted what it could, so they can't share one scale; Studio warns about it.
 */
export type WidgetListReport = { entries: WidgetListEntry[]; mixedUnits?: true } & Partial<WidgetCombined>
/** What `combine` adds to a list report: the fields as one, and how many resources are picked and not answering. */
export type WidgetCombined = { all: Record<string, unknown>; picked: number; missing: number }
/** The Owner's names and colours for an input's entries, by resource id (a placed widget's `inputEntries[inputKey]`). */
export type WidgetEntryOverrides = Readonly<Record<string, { name?: string; color?: string }>>

/** True for an input that reads its resources as a list: `multiple` on any capability that doesn't combine. */
export const isListInput = (input: Pick<WidgetInputDeclaration, 'capability' | 'multiple'> | undefined) =>
  !!input?.multiple && !widgetCombinableCapabilities.has(input.capability)
/** True for an input whose several resources combine into one report (calendar ranges). */
export const isCombinedInput = (input: Pick<WidgetInputDeclaration, 'capability' | 'multiple'> | undefined) =>
  !!input?.multiple && widgetCombinableCapabilities.has(input.capability)
/** How many entries a list input may hold. */
export const listInputLimit = (input: Pick<WidgetInputDeclaration, 'multiple'>) => Math.min(input.multiple?.max ?? widgetListInputCap, widgetListInputCap)

/** The `entry` record every list entry carries. */
export function listEntrySchema(limit: number = widgetListInputCap): V2ObjectSchema {
  return { type: 'object', properties: {
    key: { type: 'string', maxLength: 64 },
    name: { type: 'string', maxLength: 120 },
    icon: { type: 'string', maxLength: 64 },
    color: { type: 'string', maxLength: 8, enum: [...widgetEntryColors] },
    index: { type: 'integer', minimum: 0, maximum: Math.max(0, limit - 1) },
    availability: { type: 'string', maxLength: 12, enum: ['ready', 'stale', 'unavailable'] },
  }, required: ['key', 'name', 'color', 'index', 'availability'] }
}

/**
 * The report schema of a list input of `capability`: `{ entries }`, each entry the capability's report fields (absent
 * while that resource has no report) and its `entry`.
 */
export function listReportSchema(report: V2ObjectSchema, limit: number, combine?: WidgetCombine): V2ObjectSchema {
  const own = Object.fromEntries(Object.entries(report.properties).filter(([key]) => !joins(combine, key)))
  const item: V2ValueSchema = { type: 'object', properties: { ...own, entry: listEntrySchema(limit) }, required: ['entry'] }
  return { type: 'object', properties: {
    entries: { type: 'array', maxItems: limit, items: item },
    mixedUnits: { type: 'boolean' },
    ...(combine ? { all: combinedSchema(report, limit, combine), picked: { type: 'integer', minimum: 0, maximum: limit }, missing: { type: 'integer', minimum: 0, maximum: limit } } : {}),
  }, required: ['entries', ...(combine ? ['all', 'picked', 'missing'] : [])] }
}

/** Whether `combine` joins this field's lists. The entries then leave the field out, so a report carries each item once. */
const joins = (combine: WidgetCombine | undefined, key: string) => !!combine && Object.hasOwn(combine, key) && typeof combine[key] === 'object'

/** The schema of `<input>.all`. A rule that doesn't fit its field is left out; `combineProblems` names it. */
function combinedSchema(report: V2ObjectSchema, limit: number, combine: WidgetCombine): V2ObjectSchema {
  const properties = Object.fromEntries(Object.entries(combine).flatMap(([key, rule]): [string, V2ValueSchema][] => {
    const field = Object.hasOwn(report.properties, key) ? report.properties[key]! : undefined
    if (!field || combineProblem(field, rule)) return []
    if (rule === 'sum') return [[key, { type: 'number' }]]
    if (typeof rule === 'string' || field.type !== 'array' || field.items.type !== 'object') return [[key, report.required?.includes(key) ? field : { ...field, nullable: true } as V2ValueSchema]]
    const { items } = field
    return [[key, { ...field, items: { ...items, properties: { ...items.properties, entry: listEntrySchema(limit) }, required: [...items.required ?? [], 'entry'] } }]]
  }))
  return { type: 'object', properties, required: Object.keys(properties) }
}

/** What `rule` needs that `field` isn't, or undefined. */
function combineProblem(field: V2ValueSchema, rule: WidgetCombine[string]): string | undefined {
  if (rule === 'first') return undefined
  if (rule === 'sum') return field.type === 'number' || field.type === 'integer' ? undefined : 'a number'
  if (rule === 'max') return field.type === 'number' || field.type === 'integer' || field.type === 'string' ? undefined : 'a number or text'
  if (field.type !== 'array' || field.items.type !== 'object' || Object.hasOwn(field.items.properties, 'entry')) return 'a list of objects without an entry field'
  const { properties } = field.items
  const wrong = rule.by.find(key => !Object.hasOwn(properties, key) || !['number', 'integer', 'string'].includes(properties[key]!.type))
  return wrong === undefined ? undefined : `items with a number or text in ${wrong}`
}

/** The fields `combine` names that the report doesn't have, or whose kind the rule can't take. */
export function combineProblems(report: V2ObjectSchema, combine: WidgetCombine): { key: string; expected: string }[] {
  return Object.entries(combine).flatMap(([key, rule]) => {
    const expected = Object.hasOwn(report.properties, key) ? combineProblem(report.properties[key]!, rule) : 'a field of the report'
    return expected ? [{ key, expected }] : []
  })
}

const byText = new Intl.Collator('en', { sensitivity: 'base' })
const instant = /^\d{4}-\d{2}-\d{2}T/
/** Numbers by size, times by when they are, whatever their offset, and other text by the alphabet; a missing value goes last. */
function order(a: unknown, b: unknown, descending: boolean): number {
  if (a === undefined || a === null || b === undefined || b === null) return Number(a === undefined || a === null) - Number(b === undefined || b === null)
  const times = typeof a === 'string' && typeof b === 'string' && instant.test(a) && instant.test(b) ? Date.parse(a) - Date.parse(b) : NaN
  const found = typeof a === 'number' && typeof b === 'number' ? a - b : Number.isFinite(times) ? times : byText.compare(String(a), String(b))
  return descending ? -found : found
}

/**
 * The report with its resources also read as one, when the input asks for it (HAK-672). Shared by the server and Studio's
 * previews. `schema`: the capability's report, for how many items a joined list keeps.
 */
export function combineList(report: WidgetListReport, input: Pick<WidgetInputDeclaration, 'multiple'>, schema: V2ObjectSchema | undefined): WidgetListReport {
  const combine = input.multiple?.combine
  if (!combine) return report
  const all = Object.fromEntries(Object.entries(combine).map(([key, rule]): [string, unknown] => {
    const values = report.entries.flatMap(item => Object.hasOwn(item, key) && item[key] !== null ? [item[key]] : [])
    if (rule === 'sum') return [key, values.reduce<number>((total, value) => total + (typeof value === 'number' ? value : 0), 0)]
    if (rule === 'first') return [key, values[0] ?? null]
    if (rule === 'max') return [key, values.length ? values.reduce((most, value) => (value as number) > (most as number) ? value : most) : null]
    const field = schema?.properties[key]
    const items = report.entries.flatMap(item => Array.isArray(item[key]) ? (item[key] as Record<string, unknown>[]).map(own => ({ ...own, entry: item.entry } as Record<string, unknown>)) : [])
      .sort((a, b) => rule.by.reduce((found, by) => found || order(a[by], b[by], !!rule.descending), 0))
    return [key, field?.type === 'array' ? items.slice(0, field.maxItems) : items]
  }))
  const entries = report.entries.map(item => Object.fromEntries(Object.entries(item).filter(([key]) => !joins(combine, key))) as WidgetListEntry)
  return { ...report, entries, all, picked: entries.length, missing: entries.filter(({ entry }) => entry.availability === 'unavailable').length }
}

/** The input whose resources a list's items come from: `<alias>.entries`, or a list that `combine` joins. */
export function entryList(inputs: Record<string, WidgetInputDeclaration>, ref: string): string | undefined {
  const [alias = '', field, key, ...rest] = ref.split('.')
  const input = Object.hasOwn(inputs, alias) ? inputs[alias] : undefined
  if (!isListInput(input) || rest.length) return undefined
  return (field === 'entries' && key === undefined) || (field === 'all' && key !== undefined && joins(input!.multiple!.combine, key)) ? alias : undefined
}

/** The report schema an input reads: a list input's list, else its capability's report. Undefined for an unknown capability. */
export function inputReportSchema(input: WidgetInputDeclaration, registry: WidgetRegistry): V2ObjectSchema | undefined {
  const contract = Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
  if (!contract) return undefined
  return isListInput(input) ? listReportSchema(contract.report, listInputLimit(input), input.multiple?.combine) : contract.report
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** One bound resource for `listReport`: its id, name, optional icon, its report (null when it has none) and how fresh it is. */
export type WidgetListSource = { key: string; name: string; icon?: string; report: Record<string, unknown> | null; availability: WidgetEntryAvailability | 'loading' }

/**
 * A list input's report from its resources, in order. The Owner's overrides rename and recolour entries; otherwise an
 * entry takes the resource's name and the colour of its place. A resource with no report is an entry with only `entry`,
 * unavailable. Shared by the server, the display's history reads and Studio's previews.
 */
export function listReport(sources: readonly WidgetListSource[], overrides: WidgetEntryOverrides = {}): WidgetListReport {
  const entries = sources.map((source, index): WidgetListEntry => {
    const own = Object.hasOwn(overrides, source.key) ? overrides[source.key] : undefined
    const color = (widgetEntryColors as readonly string[]).includes(own?.color ?? '') ? own!.color as CalendarColor : widgetEntryColors[index % widgetEntryColors.length]!
    const name = own?.name?.trim() ? own.name.trim().slice(0, 120) : source.name.slice(0, 120)
    const report = isRecord(source.report) ? source.report : null
    const availability: WidgetEntryAvailability = !report || source.availability === 'loading' || source.availability === 'unavailable' ? 'unavailable' : source.availability
    return { ...(report ?? {}), entry: { key: source.key, name, ...(source.icon ? { icon: source.icon } : {}), color, index, availability } }
  })
  const units = new Set(entries.flatMap(entry => typeof entry.unit === 'string' ? [entry.unit] : []))
  return { entries, ...(units.size > 1 ? { mixedUnits: true as const } : {}) }
}

/** The list's overall freshness: ready while any entry is, stale while any has a report, else unavailable. */
export function listAvailability(report: WidgetListReport): WidgetEntryAvailability {
  const states = report.entries.map(entry => entry.entry.availability)
  return states.includes('ready') ? 'ready' : states.includes('stale') ? 'stale' : 'unavailable'
}

/**
 * Power and energy readings in one list share the first entry's unit (W and kW, Wh and kWh), so they draw on one scale.
 * Readings in units that can't be converted keep theirs, and the list reports `mixedUnits`.
 */
export function alignListUnits(report: WidgetListReport): WidgetListReport {
  const scales: Record<string, [string, number]> = { W: ['W', 1], kW: ['W', 1000], MW: ['W', 1e6], Wh: ['Wh', 1], kWh: ['Wh', 1000], MWh: ['Wh', 1e6] }
  const target = report.entries.find(entry => typeof entry.unit === 'string')?.unit as string | undefined
  const goal = target && Object.hasOwn(scales, target) ? scales[target]! : undefined
  const entries = !goal ? report.entries : report.entries.map(entry => {
    const unit = typeof entry.unit === 'string' && Object.hasOwn(scales, entry.unit) ? scales[entry.unit]! : undefined
    if (!unit || unit[0] !== goal[0] || unit[1] === goal[1] || typeof entry.value !== 'number') return entry
    return { ...entry, unit: target, value: Math.round(entry.value * unit[1] / goal[1] * 1e6) / 1e6 }
  })
  const units = new Set(entries.flatMap(entry => typeof entry.unit === 'string' ? [entry.unit] : []))
  const { mixedUnits: _, ...rest } = report
  return { ...rest, entries, ...(units.size > 1 ? { mixedUnits: true as const } : {}) }
}

// The production widget format 1 client (HAK-322, doc 33 §A): what Studio and the Display share to talk to a format 1
// server. The lab transport (`./widget-lab.ts`) stays for the development host and never reaches the live API.
import { v1BoundResourceIds, v1RuntimeSnapshotSchema } from '@haku/contracts'
import type { V1Configuration, V1RuntimeInputState, V1RuntimeSnapshot, V1RuntimeWidgetState } from '@haku/contracts'
import {
  calendarRequestRange, civilDateOf, emptyCalendarRange, historyCapabilityKind, historyRequestFor, isListInput, isWidget, listAvailability, listReport, reportSettingsFor, resolveComplication, standardRegistry, validateManifest,
} from '@haku/contracts/widgets'
import type { CalendarRangeReport, CivilRange, HistoryReport, ResolvedComplication, ComplicationManifest, WidgetHostSun, WidgetManifest, WidgetPolicy, WidgetRegistry } from '@haku/contracts/widgets'
import { api, apiV1, declareWidgetFormat, RequestError } from './index.ts'

export type Handshake = { widgetFormat: number; registryDigest: string; serverVersion: string }

/** The server runs another widget format: this client can't show its widgets. Reload or update to a matching client. */
export class WidgetFormatMismatch extends Error {
  readonly serverFormat: number
  constructor(serverFormat: number) {
    super(`This Haku server runs widget format ${serverFormat}. Update Haku to use it.`)
    this.serverFormat = serverFormat
  }
}

/**
 * Check the server before loading anything else: it must run widget format 1. From then on every request declares
 * format 1, so a server that changes format later answers CLIENT_UPDATE_REQUIRED instead of sending other data.
 */
export async function checkWidgetFormat(): Promise<Handshake> {
  declareWidgetFormat(1)
  const hello = await api<Handshake>('/handshake')
  if (hello.widgetFormat !== 1) throw new WidgetFormatMismatch(hello.widgetFormat)
  return hello
}

/** True for the error a server of another format answers with. */
export const isFormatMismatch = (error: unknown) =>
  error instanceof WidgetFormatMismatch || (error instanceof RequestError && error.problem.code === 'CLIENT_UPDATE_REQUIRED')

/** A resource as the renderer takes it (`WidgetResource`). */
export type RuntimeResource = {
  id: string
  label: string
  capability: string
  report: Record<string, unknown> | null
  availability: 'ready' | 'stale' | 'unavailable' | 'loading'
  asOf?: string
  actions: string[]
  complete: boolean
  policies?: Record<string, WidgetPolicy[]>
  minIntervalMs?: number
  /** A list input's granted actions by entry resource id (HAK-482): each entry's controls are its own binding's. */
  entryActions?: Record<string, string[]>
}

/** The command spacing for an input whose snapshot gives none: the server's own default (HAK-349). */
export const defaultCommandIntervalMs = 500

const safe: WidgetPolicy = { send: 'release', feedback: 'confirmed' }
const all: WidgetPolicy[] = (['continuous', 'release'] as const).flatMap(send =>
  (['confirmed', 'optimistic'] as const).map(feedback => ({ send, feedback })))
const discrete: WidgetPolicy[] = [safe, { send: 'release', feedback: 'optimistic' }]
/**
 * Actions that take one value along a range (a slider or dial): the host may stream them while dragging. Every other
 * action sends once on release. Either may show the asked-for value until the device reports it (optimistic), when the
 * widget asks; a refusal, or no matching report after the device took it, shows the reported value again.
 */
const rangeActions = new Set(['setLevel', 'setPosition', 'setTarget', 'setWarmth', 'setVolume', 'setValue', 'seek', 'setTilt'])
/** The policies the host allows for each granted action of a binding. */
export function policiesFor(actions: readonly string[]): Record<string, WidgetPolicy[]> {
  return Object.fromEntries(actions.map(action => [action, rangeActions.has(action) ? all : discrete]))
}

/** The registry a revision's packages validate against: the standard capabilities and the extension ones it uses. */
export function registryOf(snapshot: Pick<V1RuntimeSnapshot, 'capabilities'>): WidgetRegistry {
  const extensions = Object.fromEntries((snapshot.capabilities ?? []).map(({ name, ...contract }) => [name, contract]))
  return { ...extensions, ...standardRegistry } as WidgetRegistry
}

/**
 * The picture a report names, when it is a path on this Haku server, such as a media resource's artwork (HAK-132):
 * the server rewrites the provider's reference to one, so hosts load nothing from anywhere else. Pass as resolveAsset.
 */
export function serverAsset(source: unknown): string | undefined {
  return typeof source === 'string' && /^\/api\/v1\/[\w\-./?=&%]+$/.test(source) && !source.includes('..') ? source : undefined
}

type CheckedAgainst = WidgetRegistry | V1RuntimeSnapshot['capabilities']
/** The checked packages of each set of definitions, and what they were checked against. */
const checkedPackages = new WeakMap<V1RuntimeSnapshot['definitions'], { against: CheckedAgainst; packages: ReadonlyMap<string, WidgetManifest> }>()

/**
 * Each placed widget's package, checked. A package that fails validation is left out, and its tile says that it can't be shown (`undrawnName`).
 * Checking is slow, so every snapshot with the same definitions shares one check (HAK-700): Studio draws each page of a
 * display from the snapshot, and gets a new one with every value.
 */
export function packagesOf(snapshot: Pick<V1RuntimeSnapshot, 'definitions' | 'capabilities'>, given?: WidgetRegistry): ReadonlyMap<string, WidgetManifest> {
  const against = given ?? snapshot.capabilities
  const known = checkedPackages.get(snapshot.definitions)
  if (known && known.against === against) return known.packages
  const registry = given ?? registryOf(snapshot)
  const packages = new Map<string, WidgetManifest>()
  for (const version of snapshot.definitions) {
    const manifest = version.package
    if (!isWidget(manifest)) continue
    if (validateManifest(manifest, registry).some(item => item.severity === 'error')) continue
    packages.set(version.definitionId, manifest)
  }
  checkedPackages.set(snapshot.definitions, { against, packages })
  return packages
}

/**
 * What to call a placed widget `packagesOf` left out: the name the household gave it, else the title its package
 * carries, which reads even when the rest of the package doesn't check out.
 */
export function undrawnName(definitions: V1RuntimeSnapshot['definitions'], widget: { definitionId: string; settings: Record<string, unknown> }) {
  const title = (definitions.find(item => item.definitionId === widget.definitionId)?.package as { title?: unknown } | undefined)?.title
  for (const name of [widget.settings.label, title]) if (typeof name === 'string' && name.trim()) return name.trim()
  return 'Widget'
}

/** Each complication's package by definition id (doc 29), for the slots of the revision's Full Page widgets. */
export function complicationPackagesOf(snapshot: V1RuntimeSnapshot) {
  const packages = new Map<string, ComplicationManifest>()
  for (const version of snapshot.definitions) {
    const manifest = version.package
    if (manifest.formatVersion === 1 && manifest.kind === 'complication') packages.set(version.definitionId, manifest)
  }
  return packages
}

/** Read the active revision's snapshot from the server. */
export function readSnapshot(revisionId: string, signal?: AbortSignal) {
  return apiV1('/runtime/snapshot?revisionId=' + encodeURIComponent(revisionId), v1RuntimeSnapshotSchema, { signal })
}

/** True for an input that a host reads with its own request: history and calendar ranges (doc 16, doc 25). */
export const readsOnRequest = (manifest: WidgetManifest, inputKey: string) =>
  Boolean(manifest.inputs[inputKey]?.history || manifest.inputs[inputKey]?.range)

/** True for an input whose extension makes its report from the widget's own settings (HAK-723). Its controls and its freshness are still the resource's. */
export const readsWithSettings = (manifest: WidgetManifest, inputKey: string) => Boolean(manifest.inputs[inputKey]?.settings)

/** The resources bound to an input, in order: none, one, or the list of an input with `multiple` (HAK-353). */
export const boundIds = (binding: unknown): string[] =>
  typeof binding === 'string' || Array.isArray(binding) ? v1BoundResourceIds(binding as string | string[]) : []

/** Where a placed widget is, for the reads that depend on the household's date: its settings and the household's clock. */
export type CalendarContext = { settings: Record<string, unknown>; now: number; timeZone: string; firstWeekday: number }

/**
 * An unbound optional calendar range input (HAK-353): every day it shows known and empty, so the widget draws its dates
 * and today, or its empty state, never a skeleton or an unavailable look. Undefined for any other unbound input.
 */
export function unboundCalendar(manifest: WidgetManifest, inputKey: string, context: CalendarContext): RuntimeResource | undefined {
  const input = manifest.inputs[inputKey]
  if (!input?.optional || !input.range) return
  const range = calendarRangeFor(manifest, inputKey, context.settings, context.now, context.timeZone, context.firstWeekday)
  if (!range) return
  const report = emptyCalendarRange(range, context.timeZone, input.range.maxItems, new Date(context.now).toISOString())
  return { id: 'unbound.' + inputKey, label: '', capability: input.capability, report, availability: 'ready', asOf: report.asOf, actions: [], complete: true }
}

/**
 * One placed widget's resources for the renderer, from its live input states. History and calendar range inputs come
 * from `requested` (their own reads); until a read answers they are loading. With `calendar`, an unbound optional
 * calendar range input is known and empty (`unboundCalendar`).
 */
export function widgetResources(manifest: WidgetManifest, state: V1RuntimeWidgetState | undefined, bindings: Record<string, unknown>,
  requested: Record<string, RuntimeResource | undefined> = {}, calendar?: CalendarContext): Record<string, RuntimeResource> {
  const granted = new Map<string, string[]>()
  const perEntry = new Map<string, Record<string, string[]>>()
  for (const { inputKey, action, resourceId } of state?.availableActions ?? []) {
    if (!granted.get(inputKey)?.includes(action)) granted.set(inputKey, [...granted.get(inputKey) ?? [], action])
    if (resourceId) {
      const entries = perEntry.get(inputKey) ?? {}
      entries[resourceId] = [...entries[resourceId] ?? [], action]
      perEntry.set(inputKey, entries)
    }
  }
  return Object.fromEntries(Object.entries(manifest.inputs).map(([inputKey, input]) => {
    const ids = boundIds(bindings[inputKey])
    const bound = ids[0] ?? null
    if (readsOnRequest(manifest, inputKey) && bound) {
      return [inputKey, requested[inputKey] ?? { id: ids.join(','), label: '', capability: input.capability, report: null, availability: 'loading', actions: [], complete: false }]
    }
    const empty = !bound && calendar ? unboundCalendar(manifest, inputKey, calendar) : undefined
    if (empty) return [inputKey, empty]
    const live: V1RuntimeInputState = state?.inputs[inputKey] ?? { availability: 'unavailable', value: null, receivedAt: null }
    const actions = granted.get(inputKey) ?? []
    const own = bound && readsWithSettings(manifest, inputKey) ? withSettings(live, requested[inputKey]) : live
    return [inputKey, {
      id: ids.join(',') || inputKey, label: '', capability: input.capability,
      report: own.value, availability: own.availability, ...(live.receivedAt ? { asOf: live.receivedAt } : {}),
      actions, complete: own.availability === 'ready', policies: policiesFor(actions),
      minIntervalMs: state?.commandIntervals?.[inputKey] ?? defaultCommandIntervalMs,
      ...(isListInput(input) ? { entryActions: perEntry.get(inputKey) ?? {} } : {}),
    } satisfies RuntimeResource]
  }))
}

type Reading = Pick<V1RuntimeInputState, 'availability' | 'value'>
/**
 * What an input that passes settings shows: the report made for them, only as fresh as the resource is. The resource's
 * own report stands in when the module leaves it to that (a read without a report that is `ready`), and nothing does before the
 * first answer.
 */
export function withSettings(live: Reading, read: Pick<RuntimeResource, 'report' | 'availability'> | undefined): Pick<RuntimeResource, 'availability'> & { value: Record<string, unknown> | null } {
  const value = live.value as Record<string, unknown> | null
  if (live.availability === 'unavailable' || live.availability === 'loading' || (read?.availability === 'ready' && !read.report)) return { availability: live.availability, value }
  if (!read) return { availability: 'loading', value: null }
  return { availability: read.availability === 'ready' ? live.availability : read.availability, value: read.report }
}

/** The instance's bindings and settings from the revision's configuration. */
export function placedWidget(configuration: V1Configuration, instanceId: string) {
  for (const page of configuration.pages) {
    const widget = page.widgets.find(item => item.id === instanceId)
    if (widget) return { page, widget }
  }
}

type Paths = { history: string; calendar: string; report: string }
/** Where each host reads history, ranges and the reports made from a widget's settings: a paired display, or Studio with a session that can edit the Space. */
export const displayPaths: Paths = { history: '/runtime/resource-history/', calendar: '/runtime/calendar-range/', report: '/runtime/resource-report/' }
export const spacePaths = (spaceId: string): Paths =>
  ({ history: `/spaces/${encodeURIComponent(spaceId)}/resource-history/`, calendar: `/spaces/${encodeURIComponent(spaceId)}/calendar-range/`,
    report: `/spaces/${encodeURIComponent(spaceId)}/resource-report/` })

/** How the server names a list input's entries for a display that reads them on request (snapshot `entries`, HAK-481). */
export type EntryNames = readonly { key: string; name: string; icon?: string; color?: string }[]

/**
 * A history input's bounded history (doc 16), as a renderer resource. Stale once past its own freshUntil. A list input
 * (HAK-481) reads each bound resource's history and gives `{ entries }`, named and coloured as `names` says (the
 * snapshot's `entries`, with the Owner's overrides); an entry whose read fails is unavailable.
 */
export async function readHistory(paths: Paths, manifest: WidgetManifest, inputKey: string, resourceIds: string | readonly string[], signal?: AbortSignal,
  names: EntryNames = [], placed: HistoryPlacement = {}): Promise<RuntimeResource> {
  const input = manifest.inputs[inputKey]!
  const ids = typeof resourceIds === 'string' ? [resourceIds] : resourceIds
  if (!isListInput(input)) return readOneHistory(paths, manifest, inputKey, ids[0]!, signal, placed)
  const reads = await Promise.all(ids.map(id => readOneHistory(paths, manifest, inputKey, id, signal, placed)))
  const named = new Map(names.map(item => [item.key, item]))
  const report = listReport(reads.map((read, index) => ({ key: ids[index]!, name: named.get(ids[index]!)?.name ?? '', icon: named.get(ids[index]!)?.icon,
    report: read.report, availability: read.availability })),
    Object.fromEntries(names.map(item => [item.key, { name: item.name, ...(item.color ? { color: item.color } : {}) }])))
  const asOf = reads.flatMap(read => read.asOf ? [read.asOf] : []).sort()[0]
  const availability = listAvailability(report)
  return { id: ids.join(','), label: '', capability: input.capability, actions: [], report: availability === 'unavailable' ? null : report as unknown as Record<string, unknown>,
    availability, ...(asOf ? { asOf } : {}), complete: reads.every(read => read.complete) }
}

/** When a history resource next needs reading: its report's freshUntil, or its entries' earliest for a list input. */
export function historyFreshUntil(resource: RuntimeResource): number {
  const report = resource.report
  const entries = Array.isArray(report?.entries) ? report.entries as Record<string, unknown>[] : report ? [report] : []
  const times = entries.map(entry => typeof entry.freshUntil === 'string' ? Date.parse(entry.freshUntil) : NaN).filter(Number.isFinite)
  return times.length ? Math.min(...times) : NaN
}

/**
 * Where a widget is placed: its footprint, whose own request the input may make (HAK-488), and its settings, for a window
 * the Owner picks (P-HAK-18).
 */
export type HistoryPlacement = { footprint?: string; settings?: Readonly<Record<string, unknown>> }
async function readOneHistory(paths: Paths, manifest: WidgetManifest, inputKey: string, resourceId: string, signal?: AbortSignal,
  placed: HistoryPlacement = {}): Promise<RuntimeResource> {
  const input = manifest.inputs[inputKey]!
  const history = historyRequestFor(input, { ...placed, declared: manifest.settings })
  const kind = historyCapabilityKind[input.capability as keyof typeof historyCapabilityKind]
  const base = { id: resourceId, label: '', capability: input.capability, actions: [] }
  if (!kind || !history) return { ...base, report: null, availability: 'unavailable', complete: false }
  const query = new URLSearchParams({ kind, window: history.window, resolution: history.resolution, maxItems: String(history.maxItems),
    ...(history.compare ? { compare: history.compare } : {}) })
  try {
    const report = await api<HistoryReport>(paths.history + encodeURIComponent(resourceId) + '?' + query, { signal })
    const fresh = Date.now() < Date.parse(report.freshUntil)
    return { ...base, report, availability: fresh ? 'ready' : 'stale', asOf: report.asOf, complete: report.gaps.length === 0 }
  } catch (error) {
    if (signal?.aborted) throw error
    return { ...base, report: null, availability: 'unavailable', complete: false }
  }
}

/** How soon a host reads an input's own request again when it couldn't be read, such as from a connection still starting. */
export const readAgainMs = 10_000

/** The civil dates a calendar range input of a placed widget needs today, in the household zone. */
export function calendarRangeFor(manifest: WidgetManifest, inputKey: string, settings: Record<string, unknown>, now: number, timeZone: string, firstWeekday: number): CivilRange | undefined {
  return calendarRequestRange(manifest, inputKey, settings, civilDateOf(now, timeZone), firstWeekday)
}

/**
 * A calendar range input's events for exactly the dates the widget shows (doc 25), as a renderer resource. An input
 * bound to several calendars (`multiple`, HAK-353) reads them in one request, in binding order; the server merges them.
 */
export async function readCalendarRange(paths: Paths, manifest: WidgetManifest, inputKey: string, resourceIds: string | readonly string[], range: CivilRange, signal?: AbortSignal): Promise<RuntimeResource> {
  const input = manifest.inputs[inputKey]!
  const ids = typeof resourceIds === 'string' ? [resourceIds] : resourceIds
  const base = { id: ids.join(','), label: '', capability: input.capability, actions: [] }
  if (!input.range || !ids.length) return { ...base, report: null, availability: 'unavailable', complete: false }
  const query = new URLSearchParams({ start: range.start, end: range.end, maxItems: String(input.range.maxItems) })
  try {
    const report = await api<CalendarRangeReport>(paths.calendar + ids.map(encodeURIComponent).join(',') + '?' + query, { signal })
    return { ...base, report, availability: 'ready', asOf: report.asOf, complete: !report.truncated }
  } catch (error) {
    if (signal?.aborted) throw error
    return { ...base, report: null, availability: 'unavailable', complete: false }
  }
}

/** How often a host reads a report made from a widget's settings again. It also does when the resource reports anew. */
export const settingsReportMs = 60_000

/**
 * The report an extension makes from the widget's own settings (HAK-723), as a renderer resource. `ready` without a
 * report means that the resource's own report serves.
 */
export async function readWithSettings(paths: Paths, manifest: WidgetManifest, inputKey: string, resourceId: string, settings: Record<string, unknown>, signal?: AbortSignal): Promise<RuntimeResource> {
  const input = manifest.inputs[inputKey]!
  const base = { id: resourceId, label: '', capability: input.capability, actions: [] }
  const query = new URLSearchParams({ capability: input.capability, settings: JSON.stringify(reportSettingsFor(input, settings, manifest.settings) ?? {}) })
  try {
    const { report } = await api<{ report: Record<string, unknown> | null }>(paths.report + encodeURIComponent(resourceId) + '?' + query, { signal })
    return { ...base, report, availability: 'ready', complete: true }
  } catch (error) {
    if (signal?.aborted) throw error
    return { ...base, report: null, availability: 'unavailable', complete: false }
  }
}

/** One filled slot of a Full Page widget: the complication, its settings and its own resources (doc 29). */
export type SlotFill = { manifest: ComplicationManifest; settings: Record<string, unknown>; resources: Record<string, Pick<RuntimeResource, 'report' | 'availability'>> }

/** A published widget's filled slots, from each complication's package and state. Undefined for a widget without any. */
export function slotFills(widget: Pick<V1Configuration['pages'][number]['widgets'][number], 'complications'>, packages: ReadonlyMap<string, ComplicationManifest>,
  stateOf: (instanceId: string) => V1RuntimeWidgetState | undefined): Record<string, SlotFill> | undefined {
  return widget.complications && Object.fromEntries(Object.entries(widget.complications).flatMap(([slot, item]) => {
    const manifest = packages.get(item.definitionId)
    return manifest ? [[slot, { manifest, settings: item.settings, resources: widgetResources(manifest as never, stateOf(item.id), item.bindings) }]] : []
  }))
}

/**
 * Doc 29: each filled slot resolved to the text the face shows, from the complication's own resources and settings,
 * the host's `$sun` and the clock. The face never sees the complication's inputs.
 */
export function slotTexts(slots: Record<string, SlotFill>, env: { now: number; locale: string; timeZone: string; hourCycle: 'h12' | 'h23'; sun?: WidgetHostSun }): Record<string, ResolvedComplication> {
  return Object.fromEntries(Object.entries(slots).map(([slot, { manifest, settings, resources }]) => [slot, resolveComplication(manifest, {
    reports: Object.fromEntries(Object.entries(resources).map(([alias, resource]) => [alias, resource.availability === 'unavailable' ? null : resource.report])),
    settings, sun: env.sun,
  }, new Date(env.now), env)]))
}

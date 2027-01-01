// Chart binding and cost checks (HAK-228). Fields are checked against the bound list's item schema even when the list is
// empty, so a typo or a meter bound as a series fails at build time rather than drawing nothing.
import type { V2ValueSchema as Schema } from '../v2-capabilities.ts'
import type { WidgetChart, WidgetChartMark, WidgetChartNumber, WidgetChartStat } from './chart-types.ts'
import { historyCapabilityKind, historyCaps, type HistoryKind } from './history.ts'
import { sceneSystemPaints, sceneDevelopmentEnvelope as envelope } from './scene-expression.ts'
import { sceneCost, type SceneCost } from './scene-semantics.ts'
import type { WidgetHistoryRequest, WidgetRef } from './types.ts'

type ReportIssue = (code: string, path: string, expected: string, actual: string, hint: string) => void
/** A list source as the binding check resolved it: its schema and, for history, the kind and the requested window. */
/** `repeat`: a source with `each` draws one series per entry, up to this many (HAK-481). */
export type ChartSource = { list: Schema; history?: { kind: HistoryKind; request?: WidgetHistoryRequest }; repeat?: number }
export type ResolveSource = (ref: WidgetRef & { each?: string }, path: string) => ChartSource | undefined
/** Resolves a setting the chart reads (P-HAK-18) to its schema, failing if it isn't one of `expected` types. */
export type ResolveRef = (ref: WidgetRef, path: string, expected: string[]) => Schema | undefined
/** The paint of a mark that draws a source with `each`: each copy takes its entry's colour. */
export const entryPaint = 'entry'

const budget = { expandedMarks: envelope.expandedMarks, expandedSegments: envelope.expandedSegments, definitions: envelope.definitions }
const systemPaints = new Set<string>(sceneSystemPaints)
const numeric = ['number', 'integer']
/** Item fields that hold instants in history lists; forecast lists add time (HAK-296). Other strings are never time. */
const instantNames = new Set(['at', 'start', 'end'])
/** A rule's value read from a series (min, max or mean), as opposed to a number or a number setting. */
export const isChartStat = (value: WidgetChartNumber | WidgetChartStat): value is WidgetChartStat => typeof value === 'object' && 'stat' in value
export const isHistoryCapability = (name: string): name is keyof typeof historyCapabilityKind => Object.hasOwn(historyCapabilityKind, name)

/** The bound items a chart may draw from one source: the negotiated request where there is one, else the schema bound. */
export function chartSourceItems(source: ChartSource) {
  const bound = source.list.type === 'array' ? source.list.maxItems : 0
  const requested = source.history?.request?.maxItems
  return requested ? Math.min(bound, requested) : bound
}

export function checkChart(
  chart: WidgetChart, path: string, copies: number, cost: SceneCost, palette: readonly string[],
  fail: ReportIssue, costFailure: ReportIssue, resolveSource: ResolveSource, resolveRef: ResolveRef = () => undefined,
): void {
  /** A chart number may read a number setting (P-HAK-18). */
  const number = (value: WidgetChartNumber | WidgetChartStat | undefined, at: string) => {
    if (value && typeof value === 'object' && 'ref' in value) resolveRef(value, at, numeric)
  }
  const sources = new Map<string, ChartSource>()
  for (const [name, declared] of Object.entries(chart.sources)) {
    const at = path + '/sources/' + name
    const source = resolveSource(declared, at + '/ref')
    if (!source) continue
    if (source.list.type !== 'array' || source.list.items.type !== 'object') {
      fail('LIST_REQUIRED', at + '/ref', 'list of objects', source.list.type, 'Bind a bounded list of records.')
      continue
    }
    sources.set(name, source)
  }
  const paints = chart.paints ?? {}
  const paletteNames = new Set(palette)
  const paint = (name: string, at: string, each = false) => {
    if (each && name === entryPaint) return
    if (!systemPaints.has(name) && !paletteNames.has(name) && !Object.hasOwn(paints, name))
      fail('DEFINITION_MISSING', at, 'declared paint', name, 'Use a system paint, palette color or chart gradient.')
  }

  let exceeded = false
  const charge = (dimension: keyof typeof budget, units: number, at: string) => chargeAll(dimension, units, at)
  function chargeAll(dimension: keyof typeof budget, units: number, at: string) {
    if (exceeded) return
    const next = cost[dimension] + units * copies
    if (!Number.isSafeInteger(next) || next > budget[dimension]) {
      costFailure('COST_LIMIT', at, `≤ ${budget[dimension]} ${dimension}`, String(next), 'Lower maxItems or draw fewer marks.')
      exceeded = true
      return
    }
    cost[dimension] = next
  }

  for (const [name, gradient] of Object.entries(paints)) {
    const at = path + '/paints/' + name
    charge('definitions', 1 + gradient.stops.length, at)
    if (systemPaints.has(name) || paletteNames.has(name)) fail('RESERVED_PAINT', at, 'unique local name', name, 'Choose a name distinct from system and palette paints.')
    let last = 0
    for (const [i, [offset, color]] of gradient.stops.entries()) {
      if (offset < last) fail('INVALID_PAINT', at + '/stops/' + i + '/0', 'nondecreasing stop offsets', String(offset), 'Order the paint stops.')
      last = offset
      if (!systemPaints.has(color) && !paletteNames.has(color))
        fail('INVALID_PAINT', at + '/stops/' + i + '/1', 'solid system or palette paint', color, 'Use solid stop colors.')
    }
  }

  // Every time source on one shared time scale must ask for the same window, or their domains cannot be compared.
  const { x, y, color } = chart.scales
  if (x?.kind === 'time') {
    const windows = new Set<string>()
    for (const [name, source] of sources) {
      if (!source.history) continue
      if (!source.history.request) fail('HISTORY_REQUEST', path + '/sources/' + name, 'input with a history request', 'none', 'Declare the window, resolution and maxItems on the input.')
      else windows.add(typeof source.history.request.window === 'object' ? source.history.request.window.ref : source.history.request.window)
    }
    if (windows.size > 1) fail('WINDOW_MISMATCH', path + '/sources', 'one requested window', [...windows].join(', '), 'Bind every series on a shared time axis to the same window.')
  }
  for (const axis of chart.axes ?? []) {
    if (!chart.scales[axis]) fail('SCALE_MISSING', path + '/axes', axis + ' scale', 'none', 'Declare the scale an axis measures.')
  }

  function item(sourceName: string, at: string) {
    const source = sources.get(sourceName)
    if (!source) {
      if (!Object.hasOwn(chart.sources, sourceName)) fail('SOURCE_MISSING', at, 'declared source', sourceName, 'Name a source declared on the chart.')
      return
    }
    return source
  }
  function field(source: ChartSource, name: string, at: string): Schema | undefined {
    let schema: Schema | undefined = source.list.type === 'array' ? source.list.items : undefined
    let required = true
    for (const part of name.split('.')) {
      if (schema?.type !== 'object') { schema = undefined; break }
      required &&= !!schema.required?.includes(part)
      schema = Object.hasOwn(schema.properties, part) ? schema.properties[part] : undefined
    }
    if (!schema) {
      fail('FIELD_MISSING', at, 'item field', name, 'Select a field of the bound list.')
      return
    }
    return required ? schema : { ...schema, nullable: true } as Schema
  }
  /** A field on the scale's axis. Nulls are allowed only where the mark breaks or leaves a gap. */
  function axisField(source: ChartSource, name: string, axis: 'x' | 'y', at: string, nulls: boolean) {
    const scale = chart.scales[axis]
    if (!scale) {
      fail('SCALE_MISSING', at, axis + ' scale', 'none', 'Declare the scale this mark draws on.')
      return
    }
    const schema = field(source, name, at)
    if (!schema) return
    if (scale.kind === 'time') {
      const leaf = name.split('.').at(-1)!
      if (scale.domain === 'items') {
        // Forecast lists name their instants time; history lists keep at, start and end.
        if (schema.type !== 'string' || !(instantNames.has(leaf) || leaf === 'time'))
          return fail('FIELD_TYPE', at, 'instant', schema.type + ' ' + leaf, 'Plot time from an instant field: time, at, start or end.')
      } else if (!source.history || schema.type !== 'string' || !instantNames.has(leaf))
        return fail('FIELD_TYPE', at, 'history instant', schema.type, 'Plot time from a history list: at, start or end.')
    } else if (scale.kind === 'category') {
      if (!['string', ...numeric].includes(schema.type)) return fail('FIELD_TYPE', at, 'string or number', schema.type, 'Name each category by a text or number field.')
      if (scale.field !== name) return fail('SCALE_FIELD', at, scale.field, name, 'Place marks by the category scale\'s own field.')
    } else if (scale.kind === 'band' && scale.of) {
      // A folded band reads an instant on the household's clock (P-HAK-18).
      const leaf = name.split('.').at(-1)!
      if (schema.type !== 'string' || !(instantNames.has(leaf) || leaf === 'time')) return fail('FIELD_TYPE', at, 'instant', schema.type, 'Fold an instant field: at, start, end or time.')
      if (scale.field !== name) return fail('SCALE_FIELD', at, scale.field, name, 'Place marks by the band scale\'s own field.')
    } else if (scale.kind === 'band') {
      if (schema.type !== 'integer') return fail('FIELD_TYPE', at, 'integer', schema.type, 'Band positions are zero-based integers.')
      if (scale.field !== name) return fail('SCALE_FIELD', at, scale.field, name, 'Place marks by the band scale\'s own field.')
    } else if (!numeric.includes(schema.type)) return fail('FIELD_TYPE', at, 'number', schema.type, 'Plot a numeric field on a linear scale.')
    if (schema.nullable && !nulls) fail('NULL_POLICY_REQUIRED', at, 'required field', 'nullable or optional', 'Break the mark at gaps or choose a required field.')
  }
  const linearY = (at: string) => {
    if (chart.scales.y && chart.scales.y.kind !== 'linear') fail('SCALE_KIND', at, 'linear y scale', chart.scales.y.kind, 'Draw this mark on a linear scale.')
  }

  chart.marks.forEach((mark: WidgetChartMark, i) => {
    const at = path + '/marks/' + i
    // A mark on a source with `each` is drawn once per entry: it costs that many times.
    const repeat = 'source' in mark ? sources.get(mark.source)?.repeat ?? 1 : 1
    // `entry` paints a copy per list entry, or each part of a whole in its entry's colour.
    if ('paint' in mark && mark.paint) paint(mark.paint, at + '/paint', repeat > 1 || mark.type === 'parts' || !!('source' in mark && chart.sources[mark.source]?.each))
    const charge = (dimension: keyof typeof budget, units: number, where: string) => chargeAll(dimension, units * repeat, where)
    switch (mark.type) {
      case 'line': case 'area': case 'point': {
        const source = item(mark.source, at + '/source')
        linearY(at + '/y')
        if (!source) return
        const items = chartSourceItems(source)
        const breaks = mark.type === 'point' || mark.gaps === 'break'
        if (chart.scales.x?.kind === 'category') fail('SCALE_KIND', at + '/x', 'time x scale', 'category', 'Draw lines, areas and points on time; use bars for categories.')
        axisField(source, mark.x, 'x', at + '/x', false)
        axisField(source, mark.y, 'y', at + '/y', breaks)
        if (mark.type === 'line' || mark.type === 'area') {
          // A stepped curve draws two segments per item; an area closes each run back to its baseline. An end dot is a dot and its halo.
          if (mark.type === 'line' && (mark.nowDot || mark.past) && x?.kind !== 'time')
            fail('SCALE_KIND', at + (mark.nowDot ? '/nowDot' : '/past'), 'time x scale', x?.kind ?? 'none', 'Mark now on a time scale.')
          charge('expandedMarks', 1 + (mark.type === 'line' ? (mark.endDot ? 2 : 0) + (mark.nowDot ? 1 : 0) : 0), at)
          charge('expandedSegments', items * (mark.curve === 'stepAfter' ? 2 : 1) + (mark.type === 'area' ? items : 0), at)
        } else charge('expandedMarks', items, at)
        return
      }
      case 'bar': {
        const source = item(mark.source, at + '/source')
        linearY(at + '/y')
        const scale = chart.scales.x
        // A time bar spans its bucket from x to x2; a category bar fills its band, so it has no end (HAK-484).
        if (scale?.kind === 'time' && mark.x2 === undefined)
          fail('BAR_EXTENT', at + '/x2', 'bucket end on a time scale', 'none', 'Give a time bar its bucket end, such as end.')
        else if (scale?.kind === 'category' && mark.x2 !== undefined)
          fail('BAR_EXTENT', at + '/x2', 'no end on a category scale', mark.x2, 'Drop x2: a category bar fills its band.')
        else if (scale && scale.kind !== 'time' && scale.kind !== 'category')
          fail('SCALE_KIND', at + '/x', 'time or category x scale', scale.kind, 'Draw bars on a time or category scale.')
        if (mark.y2 !== undefined && mark.baseline !== undefined)
          fail('BAR_EXTENT', at + '/baseline', 'a range or a baseline', 'both', 'A range bar runs from y to y2: drop the baseline.')
        // Emphasis mixes the paint toward grey, which a gradient can't take.
        if (mark.emphasis !== undefined && Object.hasOwn(paints, mark.paint))
          fail('INVALID_PAINT', at + '/paint', 'solid paint', mark.paint, 'Emphasis mutes a solid paint: use a system or palette paint.')
        if (typeof mark.emphasis === 'object') number(mark.emphasis.atLeast, at + '/emphasis/atLeast')
        if (mark.future && !(scale?.kind === 'time' && scale.domain === 'window'))
          fail('SCALE_KIND', at + '/future', 'window time scale', scale?.kind ?? 'none', 'Show buckets still to come on a history window.')
        const cut = typeof mark.track === 'object'
        if (typeof mark.track === 'object') number(mark.track.cut, at + '/track/cut')
        if (!source) return
        axisField(source, mark.x, 'x', at + '/x', false)
        if (mark.x2 !== undefined && scale?.kind === 'time') axisField(source, mark.x2, 'x', at + '/x2', false)
        axisField(source, mark.y, 'y', at + '/y', true)
        if (mark.y2 !== undefined) axisField(source, mark.y2, 'y', at + '/y2', true)
        if (mark.currentDot !== undefined) axisField(source, mark.currentDot, 'y', at + '/currentDot', true)
        // Each bar may add its track (and its cut), a divider and, for a bucket still to come, a placeholder dot; the
        // current bar one dot more.
        charge('expandedMarks', chartSourceItems(source) * (1 + (mark.track ? 1 : 0) + (cut ? 1 : 0) + (mark.dividers ? 1 : 0) + (mark.future ? 1 : 0))
          + (mark.currentDot !== undefined ? 1 : 0), at)
        return
      }
      case 'parts': {
        const source = item(mark.source, at + '/source')
        if (!source) return
        const value = field(source, mark.value, at + '/value')
        if (value && !numeric.includes(value.type)) fail('FIELD_TYPE', at + '/value', 'number', value.type, 'Size each part by a numeric field.')
        charge('expandedMarks', chartSourceItems(source) + (mark.center ? 1 : 0), at)
        return
      }
      case 'interval': {
        const source = item(mark.source, at + '/source')
        if (!source) return
        if (source.history && source.history.kind !== 'state') fail('HISTORY_KIND', at + '/source', 'state history', source.history.kind, 'Draw intervals from a state timeline.')
        if (mark.emphasis && Object.hasOwn(paints, mark.paint))
          fail('INVALID_PAINT', at + '/paint', 'solid paint', mark.paint, 'Emphasis mutes a solid paint: use a system or palette paint.')
        axisField(source, mark.x, 'x', at + '/x', false)
        axisField(source, mark.x2, 'x', at + '/x2', mark.openEnd === 'asOf')
        if (mark.where) {
          const schema = field(source, mark.where.field, at + '/where/field')
          const type = typeof mark.where.equals
          if (schema && !(schema.type === type || (type === 'number' && numeric.includes(schema.type))))
            fail('FIELD_TYPE', at + '/where/field', type, schema.type, 'Compare a field of the same type.')
          else if (schema?.type === 'string' && schema.enum && !schema.enum.includes(mark.where.equals as string))
            fail('DOMAIN_MISMATCH', at + '/where/equals', schema.enum.join(', '), String(mark.where.equals), 'Use one of the field\'s values.')
        }
        charge('expandedMarks', chartSourceItems(source), at)
        return
      }
      case 'rect': {
        const source = item(mark.source, at + '/source')
        if (!color) fail('SCALE_MISSING', at + '/color', 'color scale', 'none', 'Declare a steps color scale.')
        else if (color.field !== mark.color) fail('SCALE_FIELD', at + '/color', color.field, mark.color, 'Color cells by the color scale\'s own field.')
        if (!source) return
        if (x?.kind !== 'band' || y?.kind !== 'band') fail('SCALE_KIND', at, 'band x and y scales', `${x?.kind ?? 'none'} and ${y?.kind ?? 'none'}`, 'Place cells on band scales.')
        axisField(source, mark.x, 'x', at + '/x', false)
        axisField(source, mark.y, 'y', at + '/y', false)
        const value = field(source, mark.color, at + '/color')
        if (value && !numeric.includes(value.type)) fail('FIELD_TYPE', at + '/color', 'number', value.type, 'Color by a numeric field.')
        charge('expandedMarks', chartSourceItems(source), at)
        return
      }
      case 'rule': {
        linearY(at + '/axis')
        if (!y) fail('SCALE_MISSING', at + '/axis', 'y scale', 'none', 'Declare the scale a rule marks.')
        number(mark.value, at + '/value')
        if (isChartStat(mark.value)) {
          const source = item(mark.value.source, at + '/value/source')
          if (source) axisField(source, mark.value.field, 'y', at + '/value/field', true)
        }
        charge('expandedMarks', mark.label ? 2 : 1, at)
        return
      }
      case 'now': {
        if (x?.kind !== 'time') fail('SCALE_KIND', at, 'time x scale', x?.kind ?? 'none', 'Mark now on a time scale.')
        charge('expandedMarks', 1, at)
        return
      }
      case 'label': {
        const source = item(mark.source, at + '/source')
        if (source) axisField(source, mark.field, 'y', at + '/field', true)
        charge('expandedMarks', 1, at)
        return
      }
    }
  })

  // Scale fields must exist even if no mark draws them yet; the color scale's paints resolve like any other paint.
  for (const [axis, scale] of Object.entries(chart.scales)) {
    if (scale.kind === 'linear' && Array.isArray(scale.domain) && !(scale.domain[0] < scale.domain[1]))
      fail('DOMAIN_MISMATCH', path + '/scales/' + axis + '/domain', 'increasing domain', scale.domain.join(', '), 'List the lower bound first.')
    // The Owner's fixed scale (P-HAK-18): a toggle, and a number or number setting at each end.
    if (scale.kind === 'linear' && scale.fixed) {
      const at = path + '/scales/' + axis + '/fixed'
      resolveRef(scale.fixed.when, at + '/when', ['boolean'])
      number(scale.fixed.min, at + '/min'); number(scale.fixed.max, at + '/max')
      if (typeof scale.fixed.min === 'number' && typeof scale.fixed.max === 'number' && !(scale.fixed.min < scale.fixed.max))
        fail('DOMAIN_MISMATCH', at, 'increasing domain', scale.fixed.min + ', ' + scale.fixed.max, 'List the lower bound first.')
    }
    if (scale.kind === 'steps') scale.paints.forEach((name, i) => paint(name, path + '/scales/color/paints/' + i))
    // Half-step padding centres items in their columns; a history window is already the span the plot shows (HAK-458).
    if (scale.kind === 'time' && scale.padding && scale.domain !== 'items')
      fail('SCALE_PADDING', path + '/scales/' + axis + '/padding', 'items time scale', scale.domain, 'Pad an items time scale, or drop the padding.')
  }
  // The pill sits on an x label, so the chart draws that axis (HAK-485).
  if (chart.currentLabel && !(chart.axes?.includes('x') && (x?.kind === 'time' || x?.kind === 'category')))
    fail('AXIS_MISSING', path + '/currentLabel', 'a time or category x axis', chart.axes?.includes('x') ? x?.kind ?? 'none' : 'no x axis', 'Show the x axis, on a time or category scale.')
  if (sources.size && !chart.marks.some(mark => 'source' in mark))
    fail('SOURCE_UNUSED', path + '/marks', 'a mark that draws a source', 'none', 'Draw at least one bound series.')

  // The host's own drawing is charged too, at its limits, so declared cost bounds everything the tile can draw.
  const history = [...sources.values()].some(source => source.history)
  if (history && chart.scales.x?.kind === 'time') charge('expandedMarks', historyCaps.spans, path + '/scales/x')
  chart.marks.forEach((mark, index) => {
    if (mark.type === 'interval') charge('expandedMarks', historyCaps.spans + 2, path + '/marks/' + index)
  })
  if (chart.axes?.includes('y')) charge('expandedMarks', chartChrome.ticks * 2, path + '/axes')
  if (chart.axes?.includes('x')) charge('expandedMarks', chartChrome.ticks + (chart.currentLabel ? 2 : 0), path + '/axes')
  if (chart.legend) charge('expandedMarks', 2 * chart.marks.reduce((sum, mark) => sum + (mark.type === 'line' ? sources.get(mark.source)?.repeat ?? 1 : 0), 0), path + '/legend')
}

/** Host-drawn chrome limits: unknown spans and state lanes follow the history span cap; each axis shows at most 16 ticks. */
export const chartChrome = { ticks: 16 } as const


/** Charts anywhere in a presentation tree, with their JSON paths. */
export function chartsIn(root: unknown, base: string): { path: string; chart: WidgetChart }[] {
  const found: { path: string; chart: WidgetChart }[] = []
  const walk = (value: unknown, path: string) => {
    if (!value || typeof value !== 'object') return
    if ((value as { type?: unknown }).type === 'chart') { found.push({ path, chart: value as WidgetChart }); return }
    for (const [key, child] of Object.entries(value)) walk(child, path + '/' + key)
  }
  walk(root, base)
  return found
}

/**
 * Declared drawing cost of one chart (HAK-232): the same charges validation makes, given how many items each source
 * may carry (its negotiated maxItems, or the list's schema bound). Field checks are skipped; only counts are kept.
 */
export function measureChartCost(chart: WidgetChart, sourceOf: (ref: string) => { items: number; history?: HistoryKind }): SceneCost {
  const cost = sceneCost()
  const ignore = () => {}
  checkChart(chart, '', 1, cost, [], ignore, ignore, ({ ref }) => {
    const { items, history } = sourceOf(ref)
    return { list: { type: 'array', maxItems: items, items: { type: 'object', properties: {}, required: [] } } as unknown as Schema,
      ...(history ? { history: { kind: history } } : {}) }
  })
  return cost
}

import { z } from 'zod'
import { chartPaintSchema } from './scene-wire.ts'
import type { WidgetChartMark } from './chart-types.ts'

/** Parser guardrails for charts in the isolated development path, not kiosk measurements (HAK-106). */
export const chartDevelopmentEnvelope = { sources: 4, marks: 8, bands: 60, thresholds: 8, labelLength: 40 } as const
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).refine(key => !Object.hasOwn(Object.prototype, key))
const field = z.string().max(129).regex(/^[A-Za-z][A-Za-z0-9_]{0,63}(?:\.[A-Za-z][A-Za-z0-9_]{0,63})?$/)
// A source names an input's list, or inside a repeat the repeated item's (`$item.intervals`, P-HAK-18).
const listRef = z.strictObject({ ref: z.string().max(512).regex(/^(?:\$item|[A-Za-z]\w*)(?:\.[A-Za-z]\w*)+$/), each: name.optional() })
const finite = z.number().refine(Number.isFinite)
/** A literal or a number setting (P-HAK-18). */
const settingRef = z.strictObject({ ref: z.string().max(72).regex(/^\$settings\.[A-Za-z]\w{0,63}$/) })
const chartNumber = z.union([finite, settingRef])
const band = z.strictObject({ kind: z.literal('band'), field, count: z.int().min(1).max(chartDevelopmentEnvelope.bands), of: z.enum(['hour', 'weekday']).optional() })
  .refine(scale => scale.of === undefined || scale.count === (scale.of === 'hour' ? 24 : 7), 'Fold hours into 24 cells and weekdays into 7.')
const linear = z.strictObject({
  kind: z.literal('linear'),
  domain: z.union([z.enum(['fit', 'includeZero']), z.tuple([finite, finite]).refine(([a, b]) => a < b, 'Use an increasing domain.')]),
  unit: z.string().min(1).max(16).optional(), padding: z.enum(['auto', 'none']).optional(), resolution: z.number().positive().refine(Number.isFinite).optional(),
  minSpan: z.number().positive().refine(Number.isFinite).optional(),
  room: z.strictObject({ top: z.number().min(0).max(200).optional(), bottom: z.number().min(0).max(200).optional() }).optional(),
  // The Owner's fixed scale: a toggle setting, and a number or number setting at each end (P-HAK-18).
  fixed: z.strictObject({ when: settingRef, min: chartNumber, max: chartNumber }).optional(),
})
const steps = z.strictObject({
  kind: z.literal('steps'), field, paints: z.array(name).min(2).max(chartDevelopmentEnvelope.thresholds + 1),
  thresholds: z.array(finite).min(1).max(chartDevelopmentEnvelope.thresholds)
    .refine(list => list.every((value, i) => i === 0 || value > list[i - 1]!), 'List thresholds in increasing order.'),
  of: z.literal('max').optional(),
}).refine(scale => scale.paints.length === scale.thresholds.length + 1, 'Give one more paint than thresholds.')
  .refine(scale => scale.of === undefined || scale.thresholds.every(value => value > 0 && value <= 1), 'Give shares of the largest value, above 0 and at most 1.')
const plotted = { source: name, x: field, y: field, paint: name }
const label = z.string().max(chartDevelopmentEnvelope.labelLength).refine(value => value.trim().length > 0)
const stat = z.strictObject({ stat: z.enum(['min', 'max', 'mean']), source: name, field })
const pixels = (max: number) => z.number().positive().max(max).refine(Number.isFinite)
const mark: z.ZodType<WidgetChartMark> = z.discriminatedUnion('type', [
  z.strictObject({ ...plotted, type: z.literal('line'), gaps: z.literal('break').optional(), curve: z.enum(['linear', 'stepAfter', 'monotone']).optional(),
    pattern: z.enum(['solid', 'dash', 'dot']).optional(), stroke: z.number().min(0.5).max(8).optional(), endDot: z.boolean().optional(),
    nowDot: z.boolean().optional(), past: z.literal('faint').optional() }),
  z.strictObject({ ...plotted, type: z.literal('area'), gaps: z.literal('break').optional(), curve: z.enum(['linear', 'stepAfter', 'monotone']).optional(),
    baseline: z.union([z.literal('plotMin'), finite]).optional() }),
  z.strictObject({ ...plotted, type: z.literal('point'), radius: z.number().min(0.5).max(8).optional() }),
  z.strictObject({ ...plotted, type: z.literal('bar'), x2: field.optional(), y2: field.optional(), baseline: z.union([finite, z.literal('plotMin')]).optional(),
    width: z.union([pixels(400), z.strictObject({ ratio: z.number().min(0.05).max(1) })]).optional(),
    cornerRadius: z.union([z.number().min(0).max(64).refine(Number.isFinite), z.literal('capsule')]).optional(), squareBase: z.boolean().optional(),
    track: z.union([z.boolean(), z.strictObject({ cut: chartNumber })]).optional(), currentDot: field.optional(),
    emphasis: z.union([z.literal('current'), z.strictObject({ atLeast: chartNumber })]).optional(),
    future: z.literal('dots').optional(), dividers: z.boolean().optional() }),
  z.strictObject({ type: z.literal('interval'), source: name, x: field, x2: field, paint: name,
    where: z.strictObject({ field, equals: z.union([z.string().max(64), z.boolean(), finite]) }).optional(), openEnd: z.literal('asOf').optional(),
    emphasis: z.literal('current').optional(), cornerRadius: z.union([z.number().min(0).max(64).refine(Number.isFinite), z.literal('capsule')]).optional() }),
  z.strictObject({ type: z.literal('rect'), source: name, x: field, y: field, color: field, shape: z.enum(['cell', 'dot']).optional() }),
  z.strictObject({ type: z.literal('rule'), axis: z.literal('y'), value: z.union([chartNumber, stat]), label: label.optional(), paint: name,
    labelAlign: z.enum(['start', 'end']).optional() }),
  z.strictObject({ type: z.literal('label'), source: name, stat: z.enum(['min', 'max', 'latest']), field, paint: name.optional(),
    unit: z.string().min(1).max(16).optional(), digits: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional() }),
  z.strictObject({ type: z.literal('now'), paint: name }),
  z.strictObject({ type: z.literal('parts'), source: name, value: field, paint: name, shape: z.enum(['bar', 'ring']),
    gap: z.number().min(0).max(24).refine(Number.isFinite).optional(), thickness: pixels(48).optional(),
    center: z.strictObject({ total: z.literal(true), unit: z.string().min(1).max(16).optional() }).optional() }),
])
export const chartSchema = z.strictObject({
  type: z.literal('chart'),
  sources: z.record(name, listRef).refine(sources => {
    const count = Object.keys(sources).length
    return count >= 1 && count <= chartDevelopmentEnvelope.sources
  }, `Bind 1 to ${chartDevelopmentEnvelope.sources} sources.`),
  scales: z.strictObject({
    x: z.union([z.strictObject({ kind: z.literal('time'), domain: z.enum(['window', 'items']), padding: z.literal('halfStep').optional() }), band,
      z.strictObject({ kind: z.literal('category'), field })]).optional(),
    y: z.union([linear, band]).optional(),
    color: steps.optional(),
  }),
  marks: z.array(mark).min(1).max(chartDevelopmentEnvelope.marks),
  axes: z.array(z.enum(['x', 'y'])).max(2).refine(list => new Set(list).size === list.length, 'List each axis once.').optional(),
  legend: z.literal('latest').optional(),
  reveal: z.boolean().optional(),
  currentLabel: z.literal('pill').optional(),
  summary: z.enum(['latest', 'extrema', 'compare', 'sum', 'transitions']),
  paints: z.record(name, chartPaintSchema).optional(),
})

import { z } from 'zod'
import { scenePaintSchema } from './scene-wire.ts'
import type { V3ChartMark } from './chart-types.ts'

/** Parser guardrails for charts in the isolated development path, not kiosk measurements (HAK-106). */
export const chartDevelopmentEnvelope = { sources: 4, marks: 8, bands: 60, thresholds: 8, labelLength: 40 } as const
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).refine(key => !Object.hasOwn(Object.prototype, key))
const field = z.string().max(129).regex(/^[A-Za-z][A-Za-z0-9_]{0,63}(?:\.[A-Za-z][A-Za-z0-9_]{0,63})?$/)
const listRef = z.strictObject({ ref: z.string().max(512).regex(/^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/), each: name.optional() })
const finite = z.number().refine(Number.isFinite)
const band = z.strictObject({ kind: z.literal('band'), field, count: z.int().min(1).max(chartDevelopmentEnvelope.bands) })
const linear = z.strictObject({
  kind: z.literal('linear'),
  domain: z.union([z.enum(['fit', 'includeZero']), z.tuple([finite, finite]).refine(([a, b]) => a < b, 'Use an increasing domain.')]),
  unit: z.string().min(1).max(16).optional(), padding: z.enum(['auto', 'none']).optional(), resolution: z.number().positive().refine(Number.isFinite).optional(),
  minSpan: z.number().positive().refine(Number.isFinite).optional(),
})
const steps = z.strictObject({
  kind: z.literal('steps'), field, paints: z.array(name).min(2).max(chartDevelopmentEnvelope.thresholds + 1),
  thresholds: z.array(finite).min(1).max(chartDevelopmentEnvelope.thresholds)
    .refine(list => list.every((value, i) => i === 0 || value > list[i - 1]!), 'List thresholds in increasing order.'),
}).refine(scale => scale.paints.length === scale.thresholds.length + 1, 'Give one more paint than thresholds.')
const plotted = { source: name, x: field, y: field, paint: name }
const label = z.string().max(chartDevelopmentEnvelope.labelLength).refine(value => value.trim().length > 0)
const stat = z.strictObject({ stat: z.enum(['min', 'max']), source: name, field })
const mark: z.ZodType<V3ChartMark> = z.discriminatedUnion('type', [
  z.strictObject({ ...plotted, type: z.literal('line'), gaps: z.literal('break').optional(), curve: z.enum(['linear', 'stepAfter', 'monotone']).optional(),
    pattern: z.enum(['solid', 'dash', 'dot']).optional(), stroke: z.number().min(0.5).max(8).optional() }),
  z.strictObject({ ...plotted, type: z.literal('area'), gaps: z.literal('break').optional(), curve: z.enum(['linear', 'stepAfter', 'monotone']).optional(),
    baseline: z.union([z.literal('plotMin'), finite]).optional() }),
  z.strictObject({ ...plotted, type: z.literal('point'), radius: z.number().min(0.5).max(8).optional() }),
  z.strictObject({ ...plotted, type: z.literal('bar'), x2: field, baseline: finite, currentPaint: name.optional(), opacity: z.number().min(0.1).max(1).optional() }),
  z.strictObject({ type: z.literal('interval'), source: name, x: field, x2: field, paint: name,
    where: z.strictObject({ field, equals: z.union([z.string().max(64), z.boolean(), finite]) }).optional(), openEnd: z.literal('asOf').optional() }),
  z.strictObject({ type: z.literal('rect'), source: name, x: field, y: field, color: field }),
  z.strictObject({ type: z.literal('rule'), axis: z.literal('y'), value: z.union([finite, stat]), label: label.optional(), paint: name }),
  z.strictObject({ type: z.literal('label'), source: name, stat: z.enum(['min', 'max', 'latest']), field, paint: name.optional() }),
])
export const chartSchema = z.strictObject({
  type: z.literal('chart'),
  sources: z.record(name, listRef).refine(sources => {
    const count = Object.keys(sources).length
    return count >= 1 && count <= chartDevelopmentEnvelope.sources
  }, `Bind 1 to ${chartDevelopmentEnvelope.sources} sources.`),
  scales: z.strictObject({
    x: z.union([z.strictObject({ kind: z.literal('time'), domain: z.enum(['window', 'items']), padding: z.literal('halfStep').optional() }), band]).optional(),
    y: z.union([linear, band]).optional(),
    color: steps.optional(),
  }),
  marks: z.array(mark).min(1).max(chartDevelopmentEnvelope.marks),
  axes: z.array(z.enum(['x', 'y'])).max(2).refine(list => new Set(list).size === list.length, 'List each axis once.').optional(),
  legend: z.literal('latest').optional(),
  reveal: z.boolean().optional(),
  summary: z.enum(['latest', 'extrema', 'compare', 'sum', 'transitions']),
  paints: z.record(name, scenePaintSchema).optional(),
})

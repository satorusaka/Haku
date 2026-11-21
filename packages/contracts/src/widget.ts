import { z } from 'zod'

export const idSchema = z.string().min(1).max(128)
export const footprintSchema = z.strictObject({ cols: z.int().positive(), rows: z.int().positive() })

export type WidgetNode =
  | { type: 'stack'; children: WidgetNode[] }
  | { type: 'text'; setting: 'label' }
  | { type: 'lightStatus'; input: 'light' }
  | { type: 'powerControl'; input: 'light'; action: 'setPower' }

const nodeSchema: z.ZodType<WidgetNode> = z.lazy(() => z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('stack'), children: z.array(nodeSchema) }),
  z.strictObject({ type: z.literal('text'), setting: z.literal('label') }),
  z.strictObject({ type: z.literal('lightStatus'), input: z.literal('light') }),
  z.strictObject({ type: z.literal('powerControl'), input: z.literal('light'), action: z.literal('setPower') }),
]))

// Bound traversal before running the recursive schema, including for malformed trees.
export function boundedWidgetTree<T>(schema: z.ZodType<T>, maxNodes: number) {
  const maxDepth = 8
  return z.unknown().superRefine((value, ctx) => {
    let nodeCount = 1
    function visit(node: unknown, depth: number): boolean {
      if (depth > maxDepth) return false
      if (typeof node !== 'object' || node === null || !('type' in node) || node.type !== 'stack') return true
      if (!('children' in node) || !Array.isArray(node.children)) return true
      nodeCount += node.children.length
      return nodeCount <= maxNodes && node.children.every((child: unknown) => visit(child, depth + 1))
    }
    if (!visit(value, 1)) {
      ctx.addIssue({ code: 'custom', message: `A presentation must fit within ${maxNodes} nodes and ${maxDepth} levels.` })
    }
  }).pipe(schema)
}

export const widgetDefinitionSchema = z.strictObject({
  version: z.literal(1),
  id: idSchema,
  definitionRevisionId: idSchema,
  footprints: z.array(footprintSchema).min(1).max(16),
  inputs: z.strictObject({ light: z.literal('light.v1') }),
  actions: z.strictObject({ setPower: z.strictObject({ type: z.literal('light.setPower'), input: z.literal('light') }) }),
  root: boundedWidgetTree(nodeSchema, 32),
})

export type WidgetDefinitionV1 = z.infer<typeof widgetDefinitionSchema>

export const widgetInstanceSchema = z.strictObject({
  id: idSchema,
  definitionId: idSchema,
  settings: z.strictObject({ label: z.string().max(120).refine((label) => label.trim().length > 0, 'Label is required.') }),
  bindings: z.strictObject({ light: idSchema }),
})

export const draftWidgetInstanceSchema = widgetInstanceSchema.extend({
  bindings: z.strictObject({ light: idSchema.nullable() }),
})

export type WidgetInstance = z.infer<typeof widgetInstanceSchema>

const lightReportSchema = z.strictObject({ isOn: z.boolean(), receivedAt: z.iso.datetime() })
const reportedLightSchema = z.discriminatedUnion('availability', [
  z.strictObject({ availability: z.enum(['ready', 'stale']), report: lightReportSchema }),
  z.strictObject({ availability: z.literal('unavailable'), report: z.null() }),
])

export const widgetStateSchema = z.strictObject({
  instanceId: idSchema,
  light: reportedLightSchema,
  powerAllowed: z.boolean(),
})

export type ReportedLight = z.infer<typeof reportedLightSchema>
export type WidgetState = z.infer<typeof widgetStateSchema>

export const powerIntentSchema = z.strictObject({
  instanceId: idSchema,
  action: z.literal('setPower'),
  args: z.strictObject({ isOn: z.boolean() }),
})

export type PowerIntent = z.infer<typeof powerIntentSchema>

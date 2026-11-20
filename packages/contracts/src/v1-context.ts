import { z } from 'zod'
import { v1PageIdSchema } from './v1-publication.ts'

const id = z.uuid().toLowerCase()
export const v1RuleVersionSchema = z.int().min(1).max(2147483647)
const ruleBase = z.strictObject({
  name: z.string().trim().min(1).max(120).refine(value => !/\p{Cc}/u.test(value)),
  resourceId: id,
  eventName: z.literal('changed'),
  targetPageId: v1PageIdSchema,
  priority: z.int().min(0).max(100),
  holdSeconds: z.int().min(1).max(300),
})
const lightPredicate = z.strictObject({ field: z.literal('isOn'), comparison: z.literal('eq'), value: z.boolean() })
const numberPredicate = z.strictObject({ field: z.literal('value'), comparison: z.enum(['eq', 'gt', 'lt']), value: z.number() })
const unitPredicate = z.strictObject({
  field: z.literal('unit'), comparison: z.literal('eq'), value: z.string().min(1).max(32).refine(value => !/\p{Cc}/u.test(value)),
})

export const v1RuleDraftSchema = z.discriminatedUnion('capability', [
  ruleBase.extend({ capability: z.literal('light.power.v1'), predicate: lightPredicate.nullable() }),
  ruleBase.extend({ capability: z.literal('sensor.number.v1'), predicate: z.union([numberPredicate, unitPredicate]).nullable() }),
])
export const v1RuleSchema = z.strictObject({
  id, displayId: id, version: v1RuleVersionSchema, enabled: z.boolean(), definition: v1RuleDraftSchema,
})
export const v1RuleRunSchema = z.strictObject({
  id, ruleId: id, at: z.iso.datetime(),
  outcome: z.enum(['applied', 'skipped', 'expired', 'superseded', 'failed']),
  reason: z.string().min(1).max(120).nullable(),
})
export const v1ManualNavigationSchema = z.strictObject({ revisionId: id, pageId: v1PageIdSchema })
export type V1RuleDraft = z.infer<typeof v1RuleDraftSchema>
export type V1Rule = z.infer<typeof v1RuleSchema>
export type V1RuleRun = z.infer<typeof v1RuleRunSchema>
export type V1ManualNavigation = z.infer<typeof v1ManualNavigationSchema>

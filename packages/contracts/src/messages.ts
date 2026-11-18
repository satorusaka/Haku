import { z } from 'zod'
import { idSchema, powerIntentSchema, widgetStateSchema } from './widget.ts'

const envelope = { version: z.literal(1), seq: z.int().positive() }
export const outcomeSchema = z.enum(['confirmed', 'different', 'failed', 'unconfirmed'])
export const displayFrameSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...envelope, type: z.literal('display.state'), revisionId: idSchema.nullable(), widgets: z.array(widgetStateSchema) }),
  z.strictObject({ ...envelope, type: z.literal('display.revoked'), pairingId: idSchema }),
  z.strictObject({ ...envelope, type: z.literal('heartbeat') }),
  z.strictObject({ ...envelope, type: z.literal('command.result'), revisionId: idSchema, commandId: idSchema, outcome: outcomeSchema }),
])
export const commandSchema = powerIntentSchema.extend({ revisionId: idSchema, commandId: idSchema })
export const displaySessionSchema = z.strictObject({ displayId: idSchema, pairingId: idSchema, activeRevisionId: idSchema.nullable() })
export type DisplayFrame = z.infer<typeof displayFrameSchema>
export type Command = z.infer<typeof commandSchema>
export type CommandOutcome = z.infer<typeof outcomeSchema>
export type DisplaySession = z.infer<typeof displaySessionSchema>

export type FieldIssue = { path: string; code: string; message: string }
export function fieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map(({ path, code, message }) => ({
    path: path.map((segment) => '/' + String(segment).replaceAll('~', '~0').replaceAll('/', '~1')).join(''), code, message,
  }))
}

export type Resource = { id: string; label: string; capability: 'light.v1' }
export type DisplaySummary = {
  id: string; name: string; pairingId: string | null; activeRevisionId: string | null; lastSeenAt: string | null
}

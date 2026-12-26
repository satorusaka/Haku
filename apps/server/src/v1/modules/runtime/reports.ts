// Reports a module makes for one widget's settings (HAK-723), such as a filtered part of a list too long to report whole.
// Every reader with the same settings shares one, for half a minute or until the resource itself reports again.
import { widgetReportSettings } from '@haku/contracts/widgets'
import type { WidgetReportSettings } from '@haku/contracts/widgets'
import { v2CapabilityNameSchema } from '@haku/contracts'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'

const setting = z.union([z.string().max(widgetReportSettings.characters), z.number(), z.boolean(), z.null(), z.array(z.string().max(64)).max(64)])
const settings = z.record(z.string().regex(/^[A-Za-z]\w{0,63}$/), setting)
  .refine(value => Object.keys(value).length <= widgetReportSettings.most, `Pass at most ${widgetReportSettings.most} settings.`)
export const reportQuery = z.strictObject({
  capability: v2CapabilityNameSchema,
  settings: z.string().max(widgetReportSettings.characters).transform((text, context) => {
    try { return JSON.parse(text) as unknown } catch {
      context.addIssue({ code: 'custom', message: 'Give the settings as JSON.' })
      return z.NEVER
    }
  }).pipe(settings),
})

/** Null: the module leaves it to the resource's own report. */
export type ReportOutcome = { value: Record<string, unknown> | null }
/** Asks a resource's live connection. Undefined when it can't be reached at that generation, or its module failed. */
export type ReportSource = (integrationId: string, generation: string, key: string, capability: string, settings: WidgetReportSettings) =>
  Promise<ReportOutcome | undefined>

const freshMs = 30_000
const maxEntries = 200

export function createReportCache(now = () => performance.now()) {
  type Entry = { resourceId: string; capability: string; value: ReportOutcome['value']; at: number; follows: string }
  const entries = new Map<string, Entry>()
  const pending = new Map<string, Promise<ReportOutcome | undefined>>()

  return {
    /** `follows` names the resource's latest own report, and the connection it came from: a new one makes this one old. */
    async get(resourceId: string, capability: string, given: WidgetReportSettings, follows: string, fetch: () => Promise<ReportOutcome | undefined>) {
      const id = JSON.stringify([resourceId, capability, Object.entries(given).sort(([a], [b]) => a < b ? -1 : 1)])
      const known = entries.get(id)
      if (known && known.follows === follows && now() - known.at < freshMs) return known.value
      const asking = `${id}\n${follows}`
      let answer = pending.get(asking)
      if (!answer) {
        answer = fetch().finally(() => pending.delete(asking))
        pending.set(asking, answer)
      }
      const outcome = await answer
      if (!outcome) throw new V1Problem(503, 'REPORT_UNAVAILABLE', 'The extension could not answer for these settings.')
      // Kept in the order they were last read anew, so the oldest goes first. A display still shows the last one's pictures.
      entries.delete(id)
      entries.set(id, { resourceId, capability, value: outcome.value, at: now(), follows })
      while (entries.size > maxEntries) entries.delete(entries.keys().next().value!)
      return outcome.value
    },
    /** What was last answered for a resource, for the pictures those reports name. */
    *of(resourceId: string) {
      for (const entry of entries.values()) if (entry.resourceId === resourceId && entry.value) yield { capability: entry.capability, value: entry.value }
    },
  }
}

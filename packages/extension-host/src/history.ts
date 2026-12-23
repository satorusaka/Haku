// A runtime module's history report (HAK-211, Widget Framework doc 16), as Haku accepts it. Shared by the server and the
// author's dev CLI, so both refuse the same reports.
import { createHash } from 'node:crypto'
import { v2ReportValidator } from '@haku/contracts'
import { checkHistory, historyCapabilities, historyCapabilityKind } from '@haku/contracts/widgets'
import type { HistoryIssue, HistoryReport, HistoryRequest, HistorySpan } from '@haku/contracts/widgets'

/** A report, or the reason there is none that a widget or Studio can show. */
export type RuntimeHistoryOutcome = { report: HistoryReport; issue?: undefined } | { report?: undefined; issue: HistoryIssue }

const listKey = { sample: 'samples', envelope: 'buckets', delta: 'buckets', state: 'intervals' } as const
/** The capability schema for each report kind, which bounds string lengths and fields. */
const validators = Object.fromEntries(Object.entries(historyCapabilities)
  .map(([name, contract]) => [historyCapabilityKind[name as keyof typeof historyCapabilities], v2ReportValidator(contract)]))
const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')

/**
 * Completes and checks what a module's `history` handler returned. The module supplies the unit, the items, coverage
 * and gaps, and optionally metric, asOf and freshUntil. Haku sets the kind, window, zone, profile, generation time and
 * revision, so a module can't claim a profile it wasn't asked for, and derives the summary itself. A report that would
 * need guessing is refused, never repaired. Null means the resource has no history.
 */
export function shapeHistory(value: unknown, context: {
  key: string; profile: HistoryRequest; window: HistorySpan; zone: string; now: number; refreshSeconds: number
}): RuntimeHistoryOutcome {
  const { key, profile, window, zone, now } = context
  if (value == null) return { issue: { code: 'HISTORY_NONE', path: '', message: 'This resource has no history.' } }
  if (typeof value !== 'object' || Array.isArray(value)) return { issue: { code: 'HISTORY_SHAPE', path: '', message: 'history must return a report or null.' } }
  const given = value as Record<string, unknown>
  const asOf = typeof given.asOf === 'string' ? given.asOf : iso(Math.min(now, Date.parse(window.end)))
  if (Date.parse(asOf) > now + 1000) return { issue: { code: 'HISTORY_RANGE', path: '/asOf', message: 'asOf cannot be in the future.' } }
  const { summary: _summary, ...rest } = given
  const raw = {
    coverage: [], gaps: [], ...rest,
    kind: profile.kind, metric: typeof given.metric === 'string' ? given.metric : key.slice(0, 64), window, zone,
    resolution: profile.resolution, maxItems: profile.maxItems, asOf, generatedAt: iso(now),
    freshUntil: typeof given.freshUntil === 'string' ? given.freshUntil : iso(Date.parse(asOf) + context.refreshSeconds * 1000),
    revision: createHash('sha256').update(JSON.stringify(given[listKey[profile.kind]] ?? null)).digest('hex').slice(0, 16),
  } as unknown as HistoryReport
  // An envelope's optional mean is the one field that schema can't express, so checkHistory alone takes it.
  const buckets = (raw as { buckets?: unknown }).buckets
  const shaped = validators[profile.kind]!.safeParse(profile.kind === 'envelope' && Array.isArray(buckets)
    ? { ...raw, buckets: buckets.map(bucket => {
      if (!bucket || typeof bucket !== 'object') return bucket
      const { mean: _mean, ...plain } = bucket as Record<string, unknown>
      return plain
    }) } : raw)
  if (!shaped.success) {
    const issue = shaped.error.issues[0]
    return { issue: { code: 'HISTORY_SHAPE', path: '/' + (issue?.path.join('/') ?? ''), message: issue?.message ?? 'The report does not match the history contract.' } }
  }
  const { report, issues } = checkHistory(raw)
  return report ? { report } : { issue: issues[0]! }
}

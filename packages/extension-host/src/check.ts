// What Haku makes of a module's answers: the catalog it lists, the values it reports and the history it returns. The
// author's `haku dev` and the testing kit use this, so both refuse what a server would.
import { providerResourceSchema, v2ReportValidator } from '@haku/contracts'
import type { V2CapabilityContract } from '@haku/contracts'
import { historyWindowSpan, negotiateHistory } from '@haku/contracts/widgets'
import type { HistoryIssue, HistoryReport, HistoryRequest } from '@haku/contracts/widgets'
import { shapeCalendarRange } from './calendar-dates.ts'
import type { CalendarDatesOutcome } from './calendar-dates.ts'
import { shapeHistory } from './history.ts'
import type { CallResult, Runner } from './host.ts'
import type { RuntimeDeclaration } from './registry.ts'

export type Contracts = ReadonlyMap<string, V2CapabilityContract>
export type Checked<T> = { value: T; problem?: string }
type Issues = { issues: { path: PropertyKey[]; message: string }[] }

const reasons = ({ issues }: Issues) => issues.map(issue => `${issue.path.join('.')} ${issue.message}`.trim()).join('; ')
const list = (value: unknown) => Array.isArray(value) ? value as Record<string, unknown>[] : undefined

/** Each resource a `catalog` returned, with why Haku would refuse it. */
export function checkCatalog(value: unknown, contracts: Contracts): Checked<Record<string, unknown>>[] {
  const resources = list(value)
  if (!resources) return [{ value: {}, problem: 'catalog must return a list of resources.' }]
  const seen = new Set<unknown>()
  return resources.map(resource => {
    const parsed = providerResourceSchema.safeParse(resource)
    if (!parsed.success) return { value: resource, problem: reasons(parsed.error) }
    if (seen.has(parsed.data.key)) return { value: resource, problem: 'This key is listed twice.' }
    seen.add(parsed.data.key)
    const unknown = parsed.data.capabilities.filter(capability => !contracts.has(capability))
    return { value: resource, problem: unknown.length ? `no capability file for ${unknown.join(', ')}` : undefined }
  })
}

/**
 * Each report a `refresh` or `message` returned, with why Haku would refuse it. A null value is
 * "unavailable", and returning nothing reports nothing.
 */
export function checkReports(value: unknown, contracts: Contracts): Checked<Record<string, unknown>>[] {
  const reports = value == null ? [] : list(value)
  if (!reports) return [{ value: {}, problem: 'Return a list of reports.' }]
  return reports.map(report => {
    const contract = contracts.get(String(report?.capability))
    if (!contract) return { value: report, problem: `unknown capability ${String(report?.capability)}` }
    if (report.value === null) return { value: report }
    const parsed = v2ReportValidator(contract).safeParse(report.value)
    return { value: report, problem: parsed.success ? undefined : reasons(parsed.error) }
  })
}

/** What a module makes of a link the Owner pasted (HAK-554): what it is called and holds, or why it can't be used. */
export type AddressCheck = { label: string | null; detail: string | null } | { problem: string }
export async function askAddressCheck(runner: Pick<Runner, 'call'>, { key, id }: { key: string; id: string }): Promise<AddressCheck> {
  const { value, error } = await runner.call('check', [{ key, id }])
  if (error !== undefined) return { problem: error.replace(/^(?:[A-Z]\w*)?Error: /, '').slice(0, 300) }
  const text = (item: unknown) => typeof item === 'string' ? item.replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim().slice(0, 120).trim() || null : null
  const { label, detail } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return { label: text(label), detail: text(detail) }
}

/** Asks a module for a calendar's events on some dates as Haku does, and shapes the answer. */
export async function askCalendar(runner: Pick<Runner, 'call'>, { key, start, end, zone, maxItems }: { key: string; start: string; end: string; zone: string; maxItems: number }, now: number):
Promise<Partial<CalendarDatesOutcome> & Omit<CallResult, 'value'>> {
  const { value, ...rest } = await runner.call('calendar', [{ key, start, end, zone, maxItems }])
  return rest.error === undefined ? { ...shapeCalendarRange(value, { label: key, range: { start, end }, maxItems, zone, now }), ...rest } : rest
}

/** Asks a module for one resource's history as Haku does, and shapes the answer. */
export async function askHistory(runner: Pick<Runner, 'call'>, runtime: RuntimeDeclaration, key: string, request: HistoryRequest, now: number, zone: string): Promise<
  { report?: HistoryReport; issue?: HistoryIssue; error?: string; cpuMs: number; wallMs: number }> {
  const offer = runtime.history.find(entry => entry.kind === request.kind)
  const { profile, issue } = offer ? negotiateHistory(request, offer)
    : { profile: undefined, issue: { code: 'HISTORY_KIND', path: '', message: `runtime.history has no ${request.kind} offer.` } }
  if (!profile) return { issue, cpuMs: 0, wallMs: 0 }
  const window = historyWindowSpan(profile.window, now, zone)
  const { value, error, cpuMs, wallMs } = await runner.call('history', [{
    key, kind: profile.kind, window, windowName: profile.window, resolution: profile.resolution, maxItems: profile.maxItems, zone,
  }])
  if (error) return { error, cpuMs, wallMs }
  return { ...shapeHistory(value, { key, profile, window, zone, now, refreshSeconds: runtime.refreshSeconds }), cpuMs, wallMs }
}

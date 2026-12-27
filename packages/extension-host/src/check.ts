// What Haku makes of a module's answers: the catalog it lists, the values it reports and the history it returns. The
// author's `haku dev` and the testing kit use this, so both refuse what a server would.
import { providerResourceSchema, v2ReportValidator } from '@haku/contracts'
import type { V2CapabilityContract } from '@haku/contracts'
import { historyWindowSpan, negotiateHistory } from '@haku/contracts/widgets'
import type { HistoryIssue, HistoryReport, HistoryRequest, WidgetReportSettings } from '@haku/contracts/widgets'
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

const line = (item: unknown) => typeof item === 'string' ? item.replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim().slice(0, 120).trim() || null : null

/**
 * Asks a module for the report one widget's settings call for (HAK-723), and checks it against its capability. The value
 * is null when the module leaves it to what the resource reports for everyone, as one without the handler does.
 */
export async function askReport(runner: Pick<Runner, 'call'>, request: { key: string; capability: string; settings: WidgetReportSettings }, contract: V2CapabilityContract | undefined):
Promise<Omit<CallResult, 'value'> & { value?: Record<string, unknown> | null; problem?: string }> {
  const { value, ...rest } = await runner.call('report', [request])
  if (rest.error?.includes('The module has no report handler')) return { value: null, cpuMs: rest.cpuMs, wallMs: rest.wallMs }
  if (rest.error !== undefined) return rest
  if (value == null) return { ...rest, value: null }
  if (!contract) return { ...rest, problem: `unknown capability ${request.capability}` }
  const parsed = v2ReportValidator(contract).safeParse(value)
  return parsed.success ? { ...rest, value: value as Record<string, unknown> } : { ...rest, problem: reasons(parsed.error) }
}

/** What a module makes of a link the Owner pasted (HAK-554): what it is called and holds, or why it can't be used. */
export type AddressCheck = { label: string | null; detail: string | null } | { problem: string }
export async function askAddressCheck(runner: Pick<Runner, 'call'>, { key, id }: { key: string; id: string }): Promise<AddressCheck> {
  const { value, error } = await runner.call('check', [{ key, id }])
  if (error !== undefined) return { problem: error.replace(/^(?:[A-Z]\w*)?Error: /, '').slice(0, 300) }
  const { label, detail } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  return { label: line(label), detail: line(detail) }
}

/** What a module says answers at the address in one of its settings: `name` is null when it can't tell, or why it isn't the service. */
export type AddressIdentity = { name: string | null } | { problem: string }
export async function askIdentity(runner: Pick<Runner, 'call' | 'broker'>, key: string, title: string): Promise<AddressIdentity> {
  const { value, error } = await runner.call('identify', [key])
  if (error === 'Error: The module has no identify handler') return { name: null }
  if (typeof value === 'string' && value.trim()) return { name: line(value) }
  const said = error?.replace(/^Error: /, '')
  // The module's own sentence. Any other kind of error is an answer it couldn't read, such as a web page in place of JSON.
  if (said && !/^[A-Z]\w*: /.test(said)) return { problem: said.slice(0, 300) }
  const answer = runner.broker.answered()
  const next = answer?.location !== undefined && answer.status >= 300 && answer.status < 400 ? URL.parse(answer.location, answer.url) : null
  if (next && next.origin !== answer!.url.origin) {
    return { problem: next.hostname === answer!.url.hostname ? `This address forwards to another. Use ${next.origin} instead.`
      : `This address forwards to ${next.host}. Use one that leads straight to ${title}.` }
  }
  if (answer && answer.status >= 500) return { problem: `This address answered ${answer.status}. Check that ${title} is running.` }
  return { problem: `There’s no ${title} at this address.` }
}

/** The code a module's own sign-in starts with (HAK-703), and what it wants back with each `poll`. */
export type SignInCode = { code: string; url: string; completeUrl: string | null; expiresSeconds: number; pollSeconds: number; state: unknown }
type Asked<T> = Omit<CallResult, 'value'> & { answer?: T }
const webAddress = (value: unknown, max: number) => {
  const url = typeof value === 'string' && value.length <= max ? URL.parse(value) : null
  return url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined
}
const seconds = (value: unknown, least: number, most: number, otherwise: number) => typeof value === 'number' && value > 0 ? Math.min(Math.max(value, least), most) : otherwise

/** Asks a module for the code the Owner signs in with. */
export async function askSignInCode(runner: Pick<Runner, 'call'>): Promise<Asked<SignInCode>> {
  const { value, ...rest } = await runner.call('signIn.start', [])
  if (rest.error !== undefined) return rest
  const { code, url, completeUrl, expiresSeconds, pollSeconds, state } = (value ?? {}) as Record<string, unknown>
  if (typeof code !== 'string' || !/^[\x21-\x7e](?:[\x20-\x7e]{0,62}[\x21-\x7e])?$/.test(code)) return { ...rest, error: 'signIn.start must return a code of up to 64 characters.' }
  const page = webAddress(url, 500)
  if (!page) return { ...rest, error: 'signIn.start must return url, the web address where the Owner enters the code.' }
  const complete = completeUrl == null ? null : webAddress(completeUrl, 1000)
  if (complete === undefined) return { ...rest, error: 'completeUrl must be a web address.' }
  return { ...rest, answer: { code, url: page, completeUrl: complete, expiresSeconds: seconds(expiresSeconds, 30, 1800, 600), pollSeconds: seconds(pollSeconds, 1, 60, 5), state: state ?? null } }
}

/** Asks a module whether the Owner approved the code: the token to keep, or how far they are. */
export async function askSignInToken(runner: Pick<Runner, 'call'>, state: unknown): Promise<Asked<{ token: string } | 'waiting' | 'denied' | 'expired'>> {
  const { value, ...rest } = await runner.call('signIn.poll', [state])
  if (rest.error !== undefined) return rest
  if (value === 'waiting' || value === 'denied' || value === 'expired') return { ...rest, answer: value }
  const token = (value as { token?: unknown } | null)?.token
  // It goes into headers, so it is one line of plain text.
  if (typeof token === 'string' && /^[\x21-\x7e]{1,4096}$/.test(token)) return { ...rest, answer: { token } }
  return { ...rest, error: "signIn.poll must return 'waiting', 'denied', 'expired' or { token }." }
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

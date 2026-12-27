// Signing in to a CalDAV server and finding the calendars on it (HAK-557; RFC 4791, 5397 and 6764). Haku does this
// itself, so an extension never sees the password. Requests go through the module's broker, under the same address rules.
import type { Broker, RawResponse, SignIn } from './broker.ts'
import { readDavItems } from './calendar.ts'
import type { DavItem } from './calendar-dav.ts'

/** `tasks`: the tasks in it, which is a list of its own even where the server keeps events and tasks together (HAK-779). */
export type AccountCalendar = { label: string; url: string; color?: string; tasks?: true }
export type AccountCheck =
  /** `url` is where the account's calendars are, which can be another host than the one typed, as for iCloud. */
  | { result: 'found'; url: string; calendars: AccountCalendar[] }
  | { result: 'rejected' }
  | { result: 'refused'; message: string }

const props = '<d:current-user-principal/><d:resourcetype/><d:displayname/><c:calendar-home-set/><c:supported-calendar-component-set/><a:calendar-color/>'
const propfind = `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`
const redirectsMax = 5
const calendarsMax = 200

/**
 * Where a sign-in for one server may go: that host over the same protocol or https, its subdomains, and for iCloud the
 * hosts it spreads accounts over.
 */
export function sameService(typed: URL, next: URL) {
  if (next.protocol !== 'https:' && next.origin !== typed.origin) return false
  if (next.protocol === typed.protocol && next.host === typed.host) return true
  if (next.port) return false
  return next.hostname === typed.hostname || next.hostname.endsWith(`.${typed.hostname}`)
    || (typed.hostname.endsWith('.icloud.com') && next.hostname.endsWith('.icloud.com'))
}

/** The places to look for a server's calendars, from the address the Owner typed. */
function starts(typed: URL) {
  const known = [new URL('/.well-known/caldav', typed), new URL('/', typed), new URL('/remote.php/dav/', typed)]
  return typed.pathname === '/' ? known : [typed, ...known]
}

type Found = { at: URL; response: RawResponse }
/** Asks for a resource's properties, following redirects that stay with the service. */
async function ask(broker: Broker, setting: string, typed: URL, url: URL, depth: 0 | 1, signIn?: SignIn): Promise<Found | undefined> {
  let at = url
  for (let hop = 0; hop <= redirectsMax; hop++) {
    if (!sameService(typed, at)) return undefined
    const response = await broker.dav(at, setting, { method: 'PROPFIND', depth, body: propfind }, signIn)
    const next = response.status >= 300 && response.status < 400 ? URL.parse(response.headers.location ?? '', at.href) : null
    if (!next) return { at, response }
    at = next
  }
  return undefined
}
const takesPasswords = ({ headers }: RawResponse) => /\bbasic\b/i.test(headers['www-authenticate'] ?? '')
const list = async ({ response }: Found) => response.status === 207 ? await readDavItems(response.body) ?? undefined : undefined

/** Whether an address is a calendar server the Owner can sign in to. Sends no sign-in. */
export async function findCalendarServer(broker: Broker, setting: string, typed: URL): Promise<boolean> {
  for (const start of starts(typed)) {
    const found = await ask(broker, setting, typed, start, 0)
    if (!found) continue
    if (found.response.status === 401 && takesPasswords(found.response)) return true
    if (await list(found)) return true
  }
  return false
}

const calendarsIn = (home: URL, items: DavItem[]): AccountCalendar[] => items.flatMap(({ href, name, color, calendar, tasks }) => {
  const url = calendar || tasks ? URL.parse(href, home.href) : null
  if (!url || url.origin !== home.origin) return []
  const last = url.pathname.split('/').filter(Boolean).at(-1)?.slice(0, 120)
  const found = { label: name ?? last ?? home.host, url: url.href, ...color ? { color } : {} }
  return [...calendar ? [found] : [], ...tasks ? [{ ...found, tasks: true as const }] : []]
})

/** Signs in and lists the account's calendars, and its task lists with `tasks`. `typed` may be the server, or where its calendars were found before. */
export async function listCalendars(broker: Broker, setting: string, typed: URL, signIn: SignIn, tasks = false): Promise<AccountCheck> {
  let unsupported = false
  for (const start of starts(typed)) {
    const found = await ask(broker, setting, typed, start, 0, signIn)
    if (!found) continue
    if (found.response.status === 401) {
      // Asking elsewhere on the server would try the same password again, and too many wrong ones lock an account.
      if (takesPasswords(found.response)) return { result: 'rejected' }
      unsupported = true
      continue
    }
    const items = await list(found)
    const [self] = items ?? []
    if (!self) continue
    let at: Found = found
    let home = self.home
    if (!home && !self.calendar && !self.tasks && self.principal) {
      const principal = URL.parse(self.principal, found.at.href)
      const answer = principal && await ask(broker, setting, typed, principal, 0, signIn)
      if (answer) {
        at = answer
        home = (await list(answer))?.[0]?.home ?? null
      }
    }
    // The address of one calendar, or of the folder they are in, says so itself.
    const folder = home ? URL.parse(home, at.at.href) : found.at
    const inside = folder && await ask(broker, setting, typed, folder, 1, signIn)
    if (!inside) continue
    const calendars = calendarsIn(inside.at, await list(inside) ?? []).filter(found => tasks || !found.tasks).slice(0, calendarsMax)
    if (calendars.length || home) return { result: 'found', url: inside.at.href, calendars }
  }
  return { result: 'refused', message: unsupported ? 'This server asks for a kind of sign-in Haku doesn’t support.' : 'Haku found no calendar server here.' }
}

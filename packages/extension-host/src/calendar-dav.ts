// What a CalDAV server answers (WebDAV multistatus XML, RFC 4918 and 4791), read in calendar-worker.ts because it comes
// from outside (HAK-557). Only what Haku asks for is kept.
import { createRequire } from 'node:module'

// The parts of saxes used here. Its own type declarations don't pass this repository's type check.
type Tag = { uri: string; local: string; attributes: Record<string, { value: string }> }
type XmlParser = {
  on(event: 'opentag' | 'closetag', handler: (tag: Tag) => void): void
  on(event: 'text' | 'cdata', handler: (text: string) => void): void
  on(event: 'error', handler: (error: Error) => void): void
  write(text: string): { close(): void }
}
const { SaxesParser } = createRequire(import.meta.url)('saxes') as { SaxesParser: new (options: { xmlns: true }) => XmlParser }

const dav = 'DAV:', caldav = 'urn:ietf:params:xml:ns:caldav', apple = 'http://apple.com/ns/ical/', server = 'http://calendarserver.org/ns/'
export type DavItem = {
  href: string
  name: string | null
  color: string | null
  /** Whether it is a calendar that holds events, rather than a folder or an inbox, and whether it is one that holds tasks. */
  calendar: boolean
  tasks: boolean
  principal: string | null
  home: string | null
  /** What changes whenever something in the calendar does, where the server has it. */
  changed: string | null
  /** The version of the file, for a report. */
  etag: string | null
  /** The iCalendar text, for a report. */
  data: string | null
}

/** Each response in the answer, or null when it isn't a multistatus. */
export function readMultistatus(source: string): DavItem[] | null {
  const parser = new SaxesParser({ xmlns: true })
  const items: DavItem[] = []
  const path: string[] = []
  let multistatus = false
  let text = ''
  let item: (DavItem & { components: string[] }) | undefined
  let failed = false
  const within = (uri: string, local: string) => path.at(-2) === `${uri} ${local}`
  parser.on('error', () => { failed = true })
  parser.on('opentag', tag => {
    path.push(`${tag.uri} ${tag.local}`)
    text = ''
    if (tag.uri === dav && tag.local === 'multistatus' && path.length === 1) multistatus = true
    else if (tag.uri === dav && tag.local === 'response') item = { href: '', name: null, color: null, calendar: false, tasks: false, principal: null, home: null, changed: null, etag: null, data: null, components: [] }
    else if (item && tag.uri === caldav && tag.local === 'calendar' && within(dav, 'resourcetype')) item.calendar = true
    else if (item && tag.uri === caldav && tag.local === 'comp') item.components.push(String(tag.attributes.name?.value ?? '').toUpperCase())
  })
  parser.on('text', chunk => { text += chunk })
  parser.on('cdata', chunk => { text += chunk })
  parser.on('closetag', tag => {
    const value = text.trim()
    if (item && tag.uri === dav && tag.local === 'href') {
      if (within(dav, 'response')) item.href = value
      else if (within(dav, 'current-user-principal')) item.principal = value
      else if (within(caldav, 'calendar-home-set')) item.home ??= value
    } else if (item && tag.uri === dav && tag.local === 'displayname') item.name = value.replace(/[\p{Cc}\p{Cs}\s]+/gu, ' ').slice(0, 120).trim() || null
    else if (item && tag.uri === apple && tag.local === 'calendar-color') item.color = /^#[0-9a-f]{6}/i.exec(value)?.[0] ?? null
    else if (item && tag.uri === server && tag.local === 'getctag') item.changed = value || null
    else if (item && tag.uri === dav && tag.local === 'getetag') item.etag = value || null
    else if (item && tag.uri === caldav && tag.local === 'calendar-data') item.data = text
    else if (item && tag.uri === dav && tag.local === 'response') {
      const { components, ...rest } = item
      items.push({ ...rest, calendar: rest.calendar && (!components.length || components.includes('VEVENT')), tasks: rest.calendar && components.includes('VTODO') })
      item = undefined
    }
    path.pop()
    text = ''
  })
  parser.write(source).close()
  return multistatus && !failed ? items : null
}

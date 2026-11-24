import { apiV1, RequestError } from '@haku/browser'
import { studioV1 } from '@haku/browser/v1'
import {
  v1DisplayDraftSchema, v1DisplayPageSchema, v1DisplayRevisionSchema, v1DisplaySummarySchema,
  v1PairingPageSchema, v1PairLinkSchema,
} from '@haku/contracts'

export type Display = ReturnType<typeof v1DisplaySummarySchema.parse>
export type PairLink = ReturnType<typeof v1PairLinkSchema.parse>
export type Space = Awaited<ReturnType<typeof studioV1.spaces>>['items'][number]

type Page<T> = { items: T[]; nextCursor: string | null }
const displayPath = (id: string) => `/displays/${encodeURIComponent(id)}`
const fleetPath = (spaceId: string) => `/spaces/${encodeURIComponent(spaceId)}/displays`
const cursorQuery = (cursor: string | null) => cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''

async function allPages<T>(read: (cursor: string | null) => Promise<Page<T>>) {
  let cursor: string | null = null
  const visited = new Set<string>()
  const rows: T[] = []
  do {
    const page: Page<T> = await read(cursor)
    rows.push(...page.items)
    cursor = page.nextCursor
    if (cursor) {
      if (visited.has(cursor)) throw new RequestError(426, { code: 'INCOMPATIBLE_SERVER', message: 'Haku returned a repeated page. Reload Studio and try again.' })
      visited.add(cursor)
    }
  } while (cursor)
  return rows
}

async function listSpaces(signal?: AbortSignal) {
  return (await allPages(cursor => studioV1.spaces(cursor, signal))).filter(space => !space.archived)
}

async function listDisplays(spaceId: string, signal: AbortSignal) {
  return (await allPages(cursor => apiV1(fleetPath(spaceId) + cursorQuery(cursor), v1DisplayPageSchema, { signal }))).filter(display => !display.archived)
}

export async function loadFleet(signal: AbortSignal) {
  const spaces = await listSpaces(signal)
  const displays: Display[] = []
  const failedSpaces: Space[] = []
  for (let index = 0; index < spaces.length; index += 4) {
    const batch = spaces.slice(index, index + 4)
    const results = await Promise.allSettled(batch.map(space => listDisplays(space.id, signal)))
    for (const [index, result] of results.entries()) {
      if (result.status === 'fulfilled') displays.push(...result.value)
      else if (signal.aborted || (result.reason instanceof RequestError && result.reason.status === 401)) throw result.reason
      else failedSpaces.push(batch[index])
    }
  }
  return { spaces, displays, failedSpaces }
}

export function registerDisplay(spaceId: string, name: string) {
  return apiV1(fleetPath(spaceId), v1DisplaySummarySchema, { method: 'POST', body: { name } })
}

export function createPairingLink(displayId: string) {
  return apiV1(`${displayPath(displayId)}/pairing-links`, v1PairLinkSchema, { method: 'POST' })
}

export async function activePairing(displayId: string, signal?: AbortSignal) {
  const pairings = await allPages(cursor => apiV1(`${displayPath(displayId)}/pairings${cursorQuery(cursor)}`, v1PairingPageSchema, { signal }))
  return pairings.find(pairing => pairing.revokedAt === null) ?? null
}

export async function loadOverview(displayId: string, owner: boolean, signal: AbortSignal) {
  const path = displayPath(displayId)
  const display = await apiV1(path, v1DisplaySummarySchema, { signal })
  const [spaces, draft, revision, pairing] = await Promise.all([
    listSpaces(signal),
    apiV1(`${path}/draft`, v1DisplayDraftSchema, { signal }),
    display.activeRevisionId
      ? apiV1(`${path}/publications/${encodeURIComponent(display.activeRevisionId)}`, v1DisplayRevisionSchema, { signal })
      : null,
    owner ? activePairing(displayId, signal) : null,
  ])
  return { display, space: spaces.find(space => space.id === display.spaceId), draft, revision, pairing }
}

// Transport for the loopback development hosts. Never fall through to the live API.
import { canonicalJson, resolveComplication, v3DefaultPage, v3PageSize, validateManifest, type ResolvedComplication, type V3ComplicationManifest, type V3Manifest, type V3Package, type V3Registry, type V3Policy } from '@haku/contracts/v3'
import { offlineResources, reportCache, withCachedReports } from './v3/report-cache.ts'

export { documentClock, documentMinuteClock } from './v3/minute-clock.ts'
export { cacheEntries, offlineResources, reportCache, withCachedReports, type CachedReport, type ReportCache } from './v3/report-cache.ts'

/** An imported package: a widget, or a complication that faces show in their slots (doc 29). */
export type Artifact = { manifest: V3Package; digest: string }
export type Resource = {
  id: string
  label: string
  capability: string
  report: Record<string, unknown> | null
  /** `loading`: bound and connected, no report yet (doc 30). */
  availability: 'ready' | 'stale' | 'unavailable' | 'loading'
  /** When the host received this report; set on reports restored from the display's cache (HAK-283). */
  asOf?: string
  actions: string[]
  policies: Record<string, V3Policy[]>
  complete: boolean
  simulatedEffects?: Record<string,Record<string,unknown>>
  minIntervalMs?: number
}
export type TargetEnvironment = {
  locale: string; theme: 'light' | 'dark'; tinted: boolean; keyColor: string; font: 'sans' | 'mono'
  hourCycle: 'h12' | 'h23'; firstWeekday: 0 | 1 | 6; lowPower: boolean; reducedMotion: boolean
}
/** A complication chosen for a page layout's slot (doc 29), with its own bindings and settings. */
export type SlotChoice = { key: string; release: string; bindings: Record<string, string>; settings: Record<string, unknown> }
export type Placement = {
  environment?: TargetEnvironment
  footprint: string
  settings: Record<string, unknown>
  bindings: Record<string, string>
  complications?: Record<string, SlotChoice>
  /** HAK-262: publish as the page (the default) or as the display's screen saver, a Full Page layout. */
  target?: 'page' | 'screenSaver' | 'cover'
  /** With target 'cover': the event kind it opens for (HAK-263). */
  event?: string
}
/** A simulated event occurrence (HAK-263). Raising the same kind and resource again extends it. */
export type LabEvent = { id: string; kind: string; title: string; at: string; resourceId: string; source: string; dedupe: string
  resolvedAt: string | null; lingerMs: number; urgency: 'normal' | 'critical'; space: string
  /** Only when listed for one display: what it does, and for a rotate the page that shows the resource (HAK-264). */
  reaction?: 'cover' | 'rotate'; page?: string }
export type LabReaction = 'cover' | 'rotate' | 'off'
/** Who reacts to what (HAK-264): the integration's choice per kind caps each display's. */
export type LabReactions = {
  spaces: Record<string, string>
  displays: { id: string; title: string; space: string }[]
  kinds: { kind: string; title: string; urgency: 'normal' | 'critical'; suggests: LabReaction; integration: LabReaction; displays: Record<string, LabReaction> }[]
}
/** A published slot: the complication and the resources bound with its own grants. Only the host reads these. */
export type PublishedSlot = SlotChoice & { digest: string; manifest: V3ComplicationManifest; resources: Record<string, Resource> }
export type Revision = { manifest: V3Manifest; digest: string } & Placement & {
  revisionId: string
  profile: 'development'
  registryDigest: string
  evidence: { inputDigest: string; rendererDigest: string; browser: string; targets: unknown[] }
  resources: Record<string, Resource>
  complications?: Record<string, PublishedSlot>
}
/** `sun` is the lab household's next and today's sunrise and sunset at the fixture clock, for the host `$sun` scope. */
type Handshake = { formatVersion: number; profile: string; registryDigest: string; clock: string; zone: string
  sun?: { nextRising: string | null; nextSetting: string | null; rising?: string | null; setting?: string | null } }
type Problem = { code?: string; message?: string; issues?: { path: string; hint?: string; message?: string }[] }

async function request<T>(path: string, body?: string, options: { method?: string; headers?: Record<string, string> } = {}): Promise<T> {
  const response = await fetch('/api/v3/' + path, {
    method: options.method ?? (body === undefined ? 'GET' : 'POST'),
    credentials: 'omit', redirect: 'error', cache: 'no-store',
    headers: { 'x-haku-format': '3', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...options.headers },
    body,
  })
  if (!response.ok) {
    const p: Problem = await response.json().catch(() => ({}))
    const detail = p.issues?.map(issue => [issue.path, issue.hint ?? issue.message].join(' ')).join(' · ')
    throw new Error([p.code ?? response.status, p.message, detail].filter(Boolean).join(' — '))
  }
  return response.json()
}

async function digest(data: unknown) {
  const bytes = new TextEncoder().encode(canonicalJson(data))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function connect() {
  const hello = await request<Handshake>('handshake')
  if (hello.profile !== 'development' || hello.formatVersion !== 3) throw new Error('Expected the isolated v3 server.')
  const registry = await request<V3Registry>('registry')
  return createSession(hello, registry)
}

async function createSession(hello: Handshake, registry: V3Registry) {
  if (hello.formatVersion !== 3 || hello.profile !== 'development') throw new Error('Unsupported offline format.')
  if (await digest(registry) !== hello.registryDigest) throw new Error('Registry changed. Reconnect before previewing.')

  async function verify<T extends Artifact>(artifact: T) {
    const failures = validateManifest(artifact.manifest, registry).filter(x => x.severity === 'error')
    if (failures.length) throw new Error(failures.map(x => x.path + ' ' + x.hint).join(' · '))
    if (artifact.digest !== await digest(artifact.manifest)) throw new Error('Package digest mismatch.')
    return artifact
  }

  async function checkRevision(revision: Revision) {
    if (!revision.evidence?.inputDigest || revision.profile !== 'development' || revision.registryDigest !== hello.registryDigest ||
        revision.manifest.kind !== 'widget' || !revision.manifest.layouts.some(l => l.footprint === revision.footprint)) {
      throw new Error('Incompatible development revision. Reconnect and republish.')
    }
    return verify(revision)
  }
  return {
    hello, registry, checkRevision,
    packages: async () => Promise.all((await request<Artifact[]>('packages')).map(verify)),
    resources: () => request<Resource[]>('resources'),
    // Send the original bytes so duplicate members are still detectable at ingress.
    install: (json: string) => request<Artifact>('packages', json).then(verify),
    publish: async (manifest: V3Manifest, placement: Placement) =>
      request<Revision>('revisions', JSON.stringify({ key: manifest.key, release: manifest.release, digest: await digest(manifest), registryDigest: hello.registryDigest, ...placement })).then(checkRevision),
    active: () => request<Revision>('revisions/active').then(checkRevision),
    /** The published screen saver, or null when there is none (HAK-262). */
    screenSaver: () => request<Revision>('revisions/screen-saver').then(checkRevision)
      .catch(error => { if (/NO_SCREEN_SAVER/.test(String(error))) return null; throw error }),
    /** The published cover for each event kind, as a revision whose presenting input is filled per event. */
    covers: async () => Promise.all((await request<(Revision & { event: string })[]>('revisions/covers'))
      .map(async item => ({ ...await checkRevision(item), event: item.event }))),
    /** Every live event, or with a display only those it reacts to, each with its reaction. */
    events: (display?: string) => request<LabEvent[]>(display ? 'events?display=' + encodeURIComponent(display) : 'events'),
    reactions: () => request<LabReactions>('reactions'),
    /** The lab has no sign-in, so the caller says whether it acts as the Owner or an Editor. */
    setReaction: (kind: string, scope: string, reaction: LabReaction, role: 'owner' | 'editor' = 'owner') =>
      request<{ ok: true }>('reactions', JSON.stringify({ kind, scope, reaction }), { method: 'PUT', headers: { 'x-haku-role': role } }),
    raise: (kind: string, resourceId: string, phase: 'raise' | 'resolve' = 'raise') =>
      request<LabEvent>('events', JSON.stringify({ kind, resourceId, phase })),
    send: (revisionId: string, intent: { input: string; action: string; args: Record<string, unknown> }) =>
      request<{ resource: Resource }>('intents', JSON.stringify({ revisionId, ...intent })),
  }
}
export type Connection = Awaited<ReturnType<typeof connect>>

/** The lab's reference display for page layouts: its safe area in CSS pixels, landscape (doc 29). */
export const defaultDisplay = v3DefaultPage

/** A `?size=860x480` preview size, given landscape; portrait swaps the sides. */
function previewSize(search: URLSearchParams) {
  const match = /^(\d{3,4})x(\d{3,4})$/.exec(search.get('size') ?? '')
  return match ? { width: Number(match[1]), height: Number(match[2]) } : undefined
}

/**
 * The lab's target environment. A page fills the display: a Display passes its own window as `display`; Studio
 * previews the iPad size or `?size=`. The page renders at real size times the display zoom (`?zoom=`), and its size
 * class picks the layout (doc 32).
 */
export function fixtureEnvironment(connection: Connection, footprint: string, search: URLSearchParams, display?: { width: number; height: number }) {
  const [columns = 1, rows = 1] = footprint.split('x').map(Number)
  const asked = Number(search.get('zoom'))
  const household = [75, 100, 125, 150, 200].includes(asked) ? asked : 100
  const pitch = 80 * household / 100
  let orientation = search.get('orientation') === 'portrait' ? 'portrait' as const : 'landscape' as const
  let width = columns * pitch - 8, height = rows * pitch - 8, zoom: number = household
  if (footprint === 'page') {
    if (display) orientation = display.width >= display.height ? 'landscape' : 'portrait'
    const landscape = display ?? previewSize(search) ?? defaultDisplay
    ;[width, height] = display ? [display.width, display.height]
      : orientation === 'landscape' ? [landscape.width, landscape.height] : [landscape.height, landscape.width]
  }
  return {
    width, height, zoom, pitch, orientation,
    ...(footprint === 'page' ? { pageSize: v3PageSize(width, height, zoom) } : {}),
    locale: search.get('locale') === 'ja-JP' ? 'ja-JP' : 'en-GB',
    timeZone: connection.hello.zone, now: Date.parse(connection.hello.clock),
    theme: search.get('theme') === 'light' ? 'light' as const : 'dark' as const,
    tinted: search.get('theme') === 'tinted', keyColor: search.get('key') === 'iris' ? '#C8A2FF' : '#28C697',
    font: search.get('font') === 'mono' ? 'mono' as const : 'sans' as const,
    hourCycle: search.get('hours') === '12' ? 'h12' as const : 'h23' as const,
    firstWeekday: search.get('week') === 'sun' ? 0 as const : search.get('week') === 'sat' ? 6 as const : 1 as const,
    lowPower: search.get('power') === 'low',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    ...(connection.hello.sun ? { sun: connection.hello.sun } : {}),
  }
}

/**
 * Doc 29: resolve each published slot with its complication's own resources, settings and the host `$sun` and clock.
 * The face receives only this text, never the complication's inputs.
 */
export function slotContent(revision: Pick<Revision, 'complications'>, env: { now: number; locale: string; timeZone: string; hourCycle: 'h12' | 'h23';
  sun?: { nextRising: string | null; nextSetting: string | null } }): Record<string, ResolvedComplication> {
  return Object.fromEntries(Object.entries(revision.complications ?? {}).map(([slot, item]) => {
    const settings = { ...Object.fromEntries(Object.entries(item.manifest.settings).map(([key, s]) => [key, s.default])), ...item.settings }
    const read = (ref: string) => {
      const [alias = '', ...path] = ref.split('.')
      let value: unknown = alias === '$sun' ? env.sun ?? undefined : alias === '$settings' ? settings
        : item.resources[alias]?.availability === 'unavailable' ? undefined : item.resources[alias]?.report ?? undefined
      for (const key of path) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[key] ?? undefined : undefined
      return value
    }
    return [slot, resolveComplication(item.manifest, read, new Date(env.now), env)]
  }))
}

// The last good revision and each binding's last report survive a reload or reboot (HAK-283). In the lab they are
// synthetic. Draw them while connecting or on network loss only: a rejected handshake or revoked revision must never
// fall back.
const cache = reportCache('haku-display-v3-lab')
export async function remember(session: Connection, revision: Revision) {
  // A quota or storage restriction cannot prevent a live render.
  await cache.set('last-good', { hello: session.hello, registry: session.registry, revision })
  await cache.save(revision.resources)
}

/** Keep the reports of a revision that just changed (after an intent, say). */
export const rememberReports = (resources: Record<string, Resource>) => cache.save(resources)

/** Fill bindings that have no report yet from the cache, faded as stale; the rest load with a skeleton. */
export async function withCache(revision: Revision): Promise<Revision> {
  const missing = Object.values(revision.resources).filter(resource => !resource.report).map(resource => resource.id)
  if (!missing.length) return revision
  return { ...revision, resources: withCachedReports(revision.resources, await cache.load(missing).catch(() => ({}))) }
}

/** The last good revision with every binding at its last cached report, stale and inert; undefined if none is kept. */
export async function offlineSnapshot() {
  const saved = await cache.get<{ hello: Handshake; registry: V3Registry; revision: Revision }>('last-good')
  if (!saved) return
  const session = await createSession(saved.hello, saved.registry)
  const revision = await session.checkRevision(saved.revision)
  const cached = await cache.load(Object.values(revision.resources).map(resource => resource.id)).catch(() => ({}))
  return { session, revision: { ...revision, resources: offlineResources(revision.resources, cached) } }
}
export { assetSource } from './v3/dev-assets.ts'

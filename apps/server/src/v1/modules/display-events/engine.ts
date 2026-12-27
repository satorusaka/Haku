import { randomUUID } from 'node:crypto'
import { v1ConfigurationSchema } from '@haku/contracts'
import type { V1Configuration, V1DisplayEvent, V1Navigation } from '@haku/contracts'
import { effectiveReaction, isEventKind, displayReactionsSchema, displayEventKinds } from '@haku/contracts/widgets'
import type { DisplayReactions, DisplayEventKind, DisplayReaction } from '@haku/contracts/widgets'
import type { Pool } from 'pg'
import type { ObservationCache } from '../integrations/observations.ts'
import type { EventSink, RaisedEvent } from '@haku/extension-host/events'

// Display events (doc 29, HAK-326; Smart rotate, ADR-026, before it). Occurrences of the host's event kinds come from
// the reports the server already keeps (media playing, a calendar event starting) and from extension modules'
// `ctx.events`. Each display reacts to each occurrence by its own reaction for the kind, capped by the integration's:
// a cover shows the display's published cover page for the kind above its pages (or the plain cover), a rotate moves
// the pages to the one showing the resource. Nothing is stored: occurrences, rotations and the pages people chose live
// in memory, and the server serving Haku is the only one.

const media = 'media.playback.v1'
const calendar = 'calendar.events.v1'
/** The capabilities whose resources an event can be about. */
const eventCapabilities = [...new Set(Object.values(displayEventKinds).map(spec => spec.capability))]
/** An observed signal must hold this long before displays react to it. */
export const holdMs = 3000
/** Media ends after this long without playing (the kind's linger). */
export const mediaEndMs = displayEventKinds['media.playing'].lingerMs
/** A calendar event is starting for its first 10 minutes. */
export const calendarWindowMs = 10 * 60_000
/** A media rotation still showing after this long ends, as a backstop the display enforces too. */
const mediaLeaseMs = 12 * 3600_000
const targetsRefreshMs = 15_000
/** The most covers one display is sent at once. */
const coverLimit = 8

type Occurrence = {
  id: string; kind: DisplayEventKind; resourceId: string; dedupe: string
  /** When it started (ms). */
  since: number; heldFrom: number; lastSeen: number
  /** Observed signals hold before they count; raised ones count at once. */
  active: boolean
  /** When it ends by itself: a calendar window, a raised kind's timer. */
  endsAt: number | null
  /** When it resolved; it lingers for its kind's linger after. */
  resolvedAt: number | null
  /** The integration's reaction (its declaration's suggestion), which caps every display's. */
  integration?: DisplayReaction
  observed: boolean
}
type Target = { resourceId: string; capability: string; pageId: string; footprint: number; order: number }
type Source = { resourceId: string; capability: string; integrationId: string; generation: string | null; connected: boolean }
type Display = {
  revisionId: string; spaceId: string; configuration: V1Configuration; reactions: DisplayReactions
  targets: Target[]; covers: Map<string, string>
}
type Rotation = { occurrenceId: string; kind: DisplayEventKind; revisionId: string; pageId: string; returnPageId: string; navigationId: string; expiresAt: number }

type TargetRow = {
  displayId: string; spaceId: string; revisionId: string; document: unknown; reactions: unknown
  instanceId: string | null; resourceId: string | null; label: string | null; capability: string | null
  integrationId: string | null; generation: string | null; connected: boolean | null
}

/** Every display with a published revision, its reactions, and the event resources its pages bind. */
async function readTargets(pool: Pool) {
  const { rows } = await pool.query<TargetRow>(`
    SELECT display.id AS "displayId", display.space_id AS "spaceId", display.active_revision_id AS "revisionId", revision.document,
      settings.settings -> 'reactions' AS reactions, bound."instanceId", bound."resourceId", bound.label, bound.capability,
      bound."integrationId", bound.generation, bound.connected
    FROM haku_v1.displays AS display
    JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
    JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    LEFT JOIN haku_v1.display_settings AS settings ON settings.display_id = display.id
    LEFT JOIN LATERAL (
      SELECT binding.instance_id AS "instanceId", resource.id AS "resourceId", resource.label, watched.capability,
        integration.id AS "integrationId", integration.connection_generation AS generation, integration.status = 'ready' AS connected
      FROM haku_v1.display_revision_bindings AS binding
      -- Calendar widgets bind a calendar's range; its events report is what says an event is starting.
      CROSS JOIN LATERAL (SELECT CASE WHEN binding.capability = $2 THEN $3 ELSE binding.capability END AS capability) AS watched
      JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
        AND resource.enablement_id IS NOT NULL AND watched.capability = ANY(resource.capabilities)
      JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
        AND integration.retired_at IS NULL AND integration.enabled
      WHERE binding.display_id = display.id AND binding.revision_id = revision.id AND watched.capability = ANY($1)
    ) AS bound ON true
    WHERE NOT display.archived
    ORDER BY display.id, bound."instanceId"
  `, [eventCapabilities, 'calendar.range.v1', calendar])
  const displays = new Map<string, Display>()
  const sources = new Map<string, Source>()
  const labels = new Map<string, string>()
  for (const row of rows) {
    if (row.resourceId && row.label) labels.set(row.resourceId, row.label)
    let display = displays.get(row.displayId)
    if (!display) {
      const parsed = v1ConfigurationSchema.safeParse(row.document)
      if (!parsed.success) continue
      const reactions = displayReactionsSchema.safeParse(row.reactions ?? {})
      const covers = new Map(parsed.data.pages.flatMap(page => page.cover ? [[page.cover, page.id] as const] : []))
      display = { revisionId: row.revisionId, spaceId: row.spaceId, configuration: parsed.data, reactions: reactions.success ? reactions.data : {}, targets: [], covers }
      displays.set(row.displayId, display)
    }
    if (!row.instanceId || !row.resourceId || !row.capability || !row.integrationId) continue
    const { configuration } = display
    // A cover page's widget only shows for its event; it isn't a page to rotate to.
    const page = configuration.pages.find(item => !item.cover && item.widgets.some(widget => widget.id === row.instanceId))
    if (!page) continue
    // A widget's footprint is its largest placement among the published orientations; a Full Page widget fills the page.
    const footprint = page.fullPage?.instanceId === row.instanceId ? Number.MAX_SAFE_INTEGER
      : Math.max(0, ...Object.values(page.layouts).flatMap(layout => layout?.placements ?? [])
        .filter(placement => placement.instanceId === row.instanceId).map(placement => placement.cols * placement.rows))
    const ordered = configuration.pageOrder.indexOf(page.id)
    const order = ordered >= 0 ? ordered : configuration.pageOrder.length + configuration.pages.indexOf(page)
    display.targets.push({ resourceId: row.resourceId, capability: row.capability, pageId: page.id, footprint, order })
    sources.set(row.resourceId + '\n' + row.capability, {
      resourceId: row.resourceId, capability: row.capability, integrationId: row.integrationId, generation: row.generation, connected: !!row.connected,
    })
  }
  return { displays, sources: [...sources.values()], labels }
}

/** The resource a raised event names: the integration's enabled resource with the catalog key and the kind's capability. */
export async function resolveEventResource(pool: Pool, integrationId: string, key: string, capability: string) {
  const { rows: [row] } = await pool.query<{ id: string; label: string }>(`
    SELECT resource.id, resource.label FROM haku_v1.resources AS resource
    WHERE resource.integration_id = $1 AND resource.external_key = $2 AND resource.retired_at IS NULL
      AND resource.enablement_id IS NOT NULL AND $3 = ANY(resource.capabilities)
  `, [integrationId, key, capability])
  return row
}

/** The navigation label older displays show: what chose the page. */
const signalOf = (kind: DisplayEventKind) => kind === 'media.playing' ? 'mediaPlaying' as const : kind === 'calendar.starting' ? 'calendarEvent' as const : undefined

type Options = {
  now?: () => number; tickMs?: number; reportFailure?: (error: unknown) => void
  /** Finds the resource a raised event names: its integration's resource with the catalog key and the capability. */
  resolveKey?: (integrationId: string, key: string, capability: string) => Promise<{ id: string; label: string } | undefined>
}

export function createDisplayEvents(pool: Pool, observations: ObservationCache, { now = () => Date.now(), tickMs = 1000, reportFailure = () => {}, resolveKey }: Options = {}) {
  let targets: Awaited<ReturnType<typeof readTargets>> = { displays: new Map(), sources: [], labels: new Map() }
  let refreshAt = 0
  let stale = true
  /** Live occurrences by dedupe key. */
  const occurrences = new Map<string, Occurrence>()
  const labels = new Map<string, string>()
  const rotations = new Map<string, Rotation>()
  /** Covers each display shows now, and their digest, so only a change notifies. */
  const covers = new Map<string, { digest: string; events: V1DisplayEvent[] }>()
  /** Occurrences someone navigated away from, by display: they can't rotate that display again until they end. */
  const suppressed = new Map<string, Set<string>>()
  /** The page each display was last put on by hand, for returning after a rotation. */
  const chosen = new Map<string, { revisionId: string; pageId: string }>()
  const listeners = new Set<(displayId: string) => void>()
  let timer: NodeJS.Timeout | undefined
  let running: Promise<void> | undefined
  let stopped = false

  function notify(displayId: string) {
    for (const listener of listeners) listener(displayId)
  }

  /** Whether an occurrence still counts at `at`: started, and not yet past its end or linger. */
  function live(item: Occurrence, at: number) {
    if (!item.active) return false
    if (item.endsAt !== null && at >= item.endsAt) return false
    return item.resolvedAt === null || at < item.resolvedAt + displayEventKinds[item.kind].lingerMs
  }

  function observe(at: number) {
    const seen = new Set<string>()
    const track = (dedupe: string, kind: DisplayEventKind, resourceId: string, since: number, endsAt: number | null) => {
      seen.add(dedupe)
      const item = occurrences.get(dedupe) ?? { id: randomUUID(), kind, resourceId, dedupe, since, heldFrom: at, lastSeen: at, active: false, endsAt, resolvedAt: null, observed: true }
      item.lastSeen = at
      item.resolvedAt = null
      if (!item.active && at - item.heldFrom >= holdMs) item.active = true
      occurrences.set(dedupe, item)
    }
    for (const source of targets.sources) {
      const report = observations.read(source.integrationId, source.generation, source.resourceId, source.capability, source.connected)
      const value = report.value as Record<string, unknown> | null
      if (source.capability === media) {
        if (report.availability === 'ready' && value?.state === 'playing') track('observed:media:' + source.resourceId, 'media.playing', source.resourceId, at, null)
      } else if (source.capability === calendar && value && Array.isArray(value.events)) {
        // Start times are absolute, so a calendar report that is a little old still says which event is starting.
        for (const event of value.events as Array<Record<string, unknown>>) {
          if (event.allDay !== false || typeof event.start !== 'string') continue
          const start = Date.parse(event.start)
          if (!(start <= at && at < start + calendarWindowMs)) continue
          track(['observed:calendar', source.resourceId, event.start, event.title].join('\n'), 'calendar.starting', source.resourceId, start, start + calendarWindowMs)
        }
      }
    }
    for (const [key, item] of occurrences) {
      if (item.observed && !seen.has(key)) {
        // Media that stops before it held never started; once started it resolves and lingers. A calendar event ends.
        if (!item.active || item.kind === 'calendar.starting') { occurrences.delete(key); continue }
        if (item.resolvedAt === null) item.resolvedAt = item.lastSeen
      }
      if (item.active && !live(item, at)) occurrences.delete(key)
    }
  }

  function decide(displayId: string, display: Display | undefined, at: number) {
    const current = rotations.get(displayId)
    const active = [...occurrences.values()].filter(item => live(item, at))
    const ids = new Set(active.map(item => item.id))
    const blocked = suppressed.get(displayId) ?? new Set<string>()
    for (const id of blocked) if (!ids.has(id)) blocked.delete(id)
    // A rotation that outlived its lease ends as if someone had navigated away.
    if (current && at >= current.expiresAt) blocked.add(current.occurrenceId)
    if (blocked.size) suppressed.set(displayId, blocked)
    else suppressed.delete(displayId)

    let best: { item: Occurrence; target: Target } | undefined
    const showing: Array<{ item: Occurrence; pageId: string | null }> = []
    if (display) {
      // A display reacts to resources of its own Space (those its Space's displays publish); critical kinds reach all.
      const spaceResources = new Set([...targets.displays.values()].filter(other => other.spaceId === display.spaceId)
        .flatMap(other => other.targets.map(target => target.resourceId)))
      for (const item of active) {
        const capability = displayEventKinds[item.kind].capability
        const shows = display.targets.filter(target => target.resourceId === item.resourceId && target.capability === capability)
        const reaction = effectiveReaction({
          kind: item.kind, integration: item.integration, display: display.reactions[item.kind],
          sameSpace: spaceResources.has(item.resourceId), hasCover: display.covers.has(item.kind), pageShowsResource: shows.length > 0,
        })
        if (reaction === 'cover') showing.push({ item, pageId: display.covers.get(item.kind) ?? null })
        if (reaction !== 'rotate' || blocked.has(item.id)) continue
        const target = shows.sort((left, right) => right.footprint - left.footprint || left.order - right.order)[0]!
        // Calendar events outrank media; between occurrences of one kind, the newer wins.
        const rank = (entry: Occurrence) => [entry.kind === 'calendar.starting' ? 1 : 0, entry.since] as const
        if (best) {
          const [kind, since] = rank(item)
          const [bestKind, bestSince] = rank(best.item)
          if (kind < bestKind || (kind === bestKind && (since < bestSince || (since === bestSince && item.id > best.item.id)))) continue
        }
        best = { item, target }
      }
    }
    let changed = false
    const events: V1DisplayEvent[] = showing.sort((left, right) => right.item.since - left.item.since || (left.item.id < right.item.id ? -1 : 1))
      .slice(0, coverLimit).map(({ item, pageId }) => {
        const spec = displayEventKinds[item.kind]
        const ends = [item.endsAt, item.resolvedAt === null ? null : item.resolvedAt + spec.lingerMs].filter((value): value is number => value !== null)
        return {
          id: item.id, kind: item.kind, title: spec.title, at: new Date(item.since).toISOString(),
          source: (targets.labels.get(item.resourceId) ?? labels.get(item.resourceId) ?? '').slice(0, 120), resourceId: item.resourceId, urgency: spec.urgency, pageId,
          ...(ends.length ? { expiresAt: new Date(Math.min(...ends)).toISOString() } : {}),
        }
      })
    const digest = JSON.stringify([display?.revisionId, events])
    if ((covers.get(displayId)?.digest ?? JSON.stringify([display?.revisionId, []])) !== digest) {
      if (events.length) covers.set(displayId, { digest, events })
      else covers.delete(displayId)
      changed = true
    }

    if (!best || !display) {
      if (current) {
        rotations.delete(displayId)
        changed = true
      }
    } else {
      const { item, target } = best
      if (!(current && current.occurrenceId === item.id && current.revisionId === display.revisionId && current.pageId === target.pageId)) {
        const { configuration } = display
        const exists = (pageId: string | undefined) => pageId !== undefined && configuration.pages.some(page => page.id === pageId && !page.cover)
        const manual = chosen.get(displayId)
        // Return to the page the display was on before the first rotation, or Home when that page is gone.
        const before = current ? current.returnPageId : manual?.pageId
        const returnPageId = exists(before) ? before! : configuration.homePageId ?? configuration.pageOrder[0]
        if (returnPageId) {
          rotations.set(displayId, {
            occurrenceId: item.id, kind: item.kind, revisionId: display.revisionId, pageId: target.pageId, returnPageId,
            navigationId: randomUUID(), expiresAt: item.endsAt ?? at + mediaLeaseMs,
          })
          changed = true
        }
      }
    }
    if (changed) notify(displayId)
  }

  async function evaluate() {
    const at = now()
    if (stale || at >= refreshAt) {
      stale = false
      targets = await readTargets(pool)
      refreshAt = at + targetsRefreshMs
    }
    observe(at)
    for (const displayId of new Set([...targets.displays.keys(), ...rotations.keys(), ...covers.keys()])) {
      decide(displayId, targets.displays.get(displayId), at)
    }
  }

  function tick() {
    if (running || stopped) return
    running = evaluate().catch(reportFailure).finally(() => {
      running = undefined
      if (stopped) return
      timer = setTimeout(tick, tickMs)
      timer.unref()
    })
  }

  /** Re-decides at once after a raise or resolve, so a cover doesn't wait for the next tick. */
  function soon() {
    if (!stopped && !running) {
      clearTimeout(timer)
      tick()
    }
  }

  return {
    start() { stopped = false; tick() },
    /** Runs one evaluation now. Tests drive the engine with this and a fake clock instead of start(). */
    evaluate,
    /** Published pages, bindings, settings or connections changed: read the displays again before the next evaluation. */
    invalidate() { stale = true },
    subscribe(listener: (displayId: string) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** Where one integration's `ctx.events` go. */
    sink(integrationId: string): EventSink {
      return {
        async raise(event: RaisedEvent) {
          if (!isEventKind(event.kind)) return 'Raise a host event kind, such as media.playing.'
          const kind = event.kind
          const resource = await resolveKey?.(integrationId, event.key, displayEventKinds[kind].capability)
          if (!resource) return `Name a resource of ${displayEventKinds[kind].capability} from this connection.`
          labels.set(resource.id, resource.label)
          const dedupe = 'raised:' + integrationId + ':' + event.dedupe
          const at = now()
          const previous = occurrences.get(dedupe)
          occurrences.set(dedupe, {
            id: event.id, kind, resourceId: resource.id, dedupe, since: previous?.since ?? at, heldFrom: at, lastSeen: at, active: true,
            endsAt: event.expiresAt ?? null, resolvedAt: null, integration: event.reaction, observed: false,
          })
          soon()
          return undefined
        },
        resolve(id: string) {
          for (const item of occurrences.values()) if (item.id === id && !item.observed && item.resolvedAt === null) item.resolvedAt = now()
          soon()
        },
      }
    },
    /** The navigation a display should follow now, if an event chose a page on its current revision. */
    navigation(displayId: string, revisionId: string, configuration: V1Configuration): V1Navigation | undefined {
      const rotation = rotations.get(displayId)
      if (!rotation || rotation.revisionId !== revisionId || rotation.expiresAt <= now()) return undefined
      const exists = (pageId: string) => configuration.pages.some(page => page.id === pageId)
      if (!exists(rotation.pageId) || !exists(rotation.returnPageId)) return undefined
      const { navigationId, pageId, returnPageId, expiresAt, kind } = rotation
      const signal = signalOf(kind)
      return { revisionId, navigationId, pageId, returnPageId, expiresAt: new Date(expiresAt).toISOString(), ...(signal ? { signal } : {}) }
    },
    /** The events a display shows as covers now on its current revision, newest first. */
    covers(displayId: string, revisionId: string): V1DisplayEvent[] {
      const found = covers.get(displayId)
      if (!found || targets.displays.get(displayId)?.revisionId !== revisionId) return []
      const at = now()
      return found.events.filter(event => !event.expiresAt || Date.parse(event.expiresAt) > at)
    },
    /** Someone chose a page on the display: remember it, and stop the occurrences showing now from rotating it again. */
    manual(displayId: string, revisionId: string, pageId: string) {
      chosen.set(displayId, { revisionId, pageId })
      const blocked = suppressed.get(displayId) ?? new Set<string>()
      const at = now()
      for (const item of occurrences.values()) if (live(item, at)) blocked.add(item.id)
      suppressed.set(displayId, blocked)
      if (rotations.delete(displayId)) notify(displayId)
    },
    /** The resources of the events going on now, which a cover may show without a widget being bound to them. */
    resources() {
      const at = now()
      return [...occurrences.values()].filter(item => live(item, at)).map(item => item.resourceId)
    },
    /** How many displays an event is showing a page on, for diagnostics. */
    get rotating() { return rotations.size },
    async close() {
      stopped = true
      clearTimeout(timer)
      await running
    },
  }
}

export type DisplayEvents = ReturnType<typeof createDisplayEvents>

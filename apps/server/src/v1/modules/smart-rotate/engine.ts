import { randomUUID } from 'node:crypto'
import { v1ConfigurationSchema } from '@haku/contracts'
import type { V1Configuration, V1Navigation } from '@haku/contracts'
import type { Pool } from 'pg'
import type { ObservationCache } from '../integrations/observations.ts'

// Smart rotate (ADR-026). The server derives signals from the media and calendar reports it already keeps, and shows
// each display the page holding the widget bound to the signal's resource while the signal lasts. There are no rules
// to store: signals, rotations and the pages people chose live in memory, and the server serving Haku is the only one.

const media = 'media.playback.v1'
const calendar = 'calendar.events.v1'
/** A signal must hold this long before it rotates a display. */
export const holdMs = 3000
/** Media ends after this long without playing. */
export const mediaEndMs = 30_000
/** A calendar signal covers the first 10 minutes of the event. */
export const calendarWindowMs = 10 * 60_000
/** A media rotation still showing after this long ends, as a backstop the display enforces too. */
const mediaLeaseMs = 12 * 3600_000
const targetsRefreshMs = 15_000

type Kind = 'mediaPlaying' | 'calendarEvent'
type Signal = { id: string; kind: Kind; resourceId: string; since: number; heldFrom: number; lastSeen: number; endsAt: number | null; active: boolean }
type Target = { resourceId: string; kind: Kind; pageId: string; footprint: number; order: number }
type Source = { resourceId: string; capability: string; integrationId: string; generation: string | null; connected: boolean }
type Display = { revisionId: string; configuration: V1Configuration; targets: Target[] }
type Rotation = { signalId: string; kind: Kind; revisionId: string; pageId: string; returnPageId: string; navigationId: string; expiresAt: number }

type TargetRow = {
  displayId: string; revisionId: string; document: unknown; instanceId: string; resourceId: string; capability: string
  integrationId: string; generation: string | null; connected: boolean
}

/** The displays Smart rotate may move: those with the switch on whose published pages bind a media or calendar resource. */
async function readTargets(pool: Pool) {
  const { rows } = await pool.query<TargetRow>(`
    SELECT display.id AS "displayId", display.active_revision_id AS "revisionId", revision.document,
      binding.instance_id AS "instanceId", resource.id AS "resourceId", binding.capability,
      integration.id AS "integrationId", integration.connection_generation AS generation, integration.status = 'ready' AS connected
    FROM haku_v1.displays AS display
    JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
    JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    JOIN haku_v1.display_revision_bindings AS binding ON binding.display_id = display.id AND binding.revision_id = revision.id
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
      AND resource.enablement_id IS NOT NULL AND binding.capability = ANY(resource.capabilities)
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
    LEFT JOIN haku_v1.display_settings AS settings ON settings.display_id = display.id
    WHERE NOT display.archived AND binding.capability = ANY($1)
      AND COALESCE(settings.settings -> 'smartRotate', 'true'::jsonb) <> 'false'::jsonb
    ORDER BY display.id, binding.instance_id
  `, [[media, calendar]])
  const displays = new Map<string, Display>()
  const sources = new Map<string, Source>()
  for (const row of rows) {
    let display = displays.get(row.displayId)
    if (!display) {
      const parsed = v1ConfigurationSchema.safeParse(row.document)
      if (!parsed.success) continue
      display = { revisionId: row.revisionId, configuration: parsed.data, targets: [] }
      displays.set(row.displayId, display)
    }
    const { configuration } = display
    const page = configuration.pages.find(item => item.widgets.some(widget => widget.id === row.instanceId))
    if (!page) continue
    // A widget's footprint is its largest placement among the published orientations.
    const footprint = Math.max(0, ...Object.values(page.layouts).flatMap(layout => layout?.placements ?? [])
      .filter(placement => placement.instanceId === row.instanceId).map(placement => placement.cols * placement.rows))
    const ordered = configuration.pageOrder.indexOf(page.id)
    const order = ordered >= 0 ? ordered : configuration.pageOrder.length + configuration.pages.indexOf(page)
    display.targets.push({ resourceId: row.resourceId, kind: row.capability === media ? 'mediaPlaying' : 'calendarEvent', pageId: page.id, footprint, order })
    sources.set(row.resourceId + '\n' + row.capability, {
      resourceId: row.resourceId, capability: row.capability, integrationId: row.integrationId, generation: row.generation, connected: row.connected,
    })
  }
  return { displays, sources: [...sources.values()] }
}

type Options = { now?: () => number; tickMs?: number; reportFailure?: () => void }

export function createSmartRotate(pool: Pool, observations: ObservationCache, { now = () => Date.now(), tickMs = 1000, reportFailure = () => {} }: Options = {}) {
  let targets: Awaited<ReturnType<typeof readTargets>> = { displays: new Map(), sources: [] }
  let refreshAt = 0
  let stale = true
  const signals = new Map<string, Signal>()
  const rotations = new Map<string, Rotation>()
  /** Signals someone navigated away from, by display: they can't rotate that display again until they end. */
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

  function observe(at: number) {
    const seen = new Set<string>()
    const track = (key: string, kind: Kind, resourceId: string, since: number, endsAt: number | null) => {
      seen.add(key)
      const signal = signals.get(key) ?? { id: randomUUID(), kind, resourceId, since, heldFrom: at, lastSeen: at, endsAt, active: false }
      signal.lastSeen = at
      if (!signal.active && at - signal.heldFrom >= holdMs) signal.active = true
      signals.set(key, signal)
    }
    for (const source of targets.sources) {
      const report = observations.read(source.integrationId, source.generation, source.resourceId, source.capability, source.connected)
      const value = report.value as Record<string, unknown> | null
      if (source.capability === media) {
        if (report.availability === 'ready' && value?.state === 'playing') track(source.resourceId, 'mediaPlaying', source.resourceId, at, null)
      } else if (value && Array.isArray(value.events)) {
        // Start times are absolute, so a calendar report that is a little old still says which event is starting.
        for (const event of value.events as Array<Record<string, unknown>>) {
          if (event.allDay !== false || typeof event.start !== 'string') continue
          const start = Date.parse(event.start)
          if (!(start <= at && at < start + calendarWindowMs)) continue
          track([source.resourceId, event.start, event.title].join('\n'), 'calendarEvent', source.resourceId, start, start + calendarWindowMs)
        }
      }
    }
    for (const [key, signal] of signals) {
      if (seen.has(key)) continue
      // Media that stops before it held never started; once started it lasts until 30 seconds without playing.
      const ended = signal.kind === 'calendarEvent' || !signal.active || at - signal.lastSeen >= mediaEndMs
      if (ended) signals.delete(key)
    }
  }

  function decide(displayId: string, display: Display | undefined, at: number) {
    const current = rotations.get(displayId)
    const active = new Map([...signals.values()].filter(signal => signal.active).map(signal => [signal.id, signal]))
    const blocked = suppressed.get(displayId) ?? new Set<string>()
    for (const id of blocked) if (!active.has(id)) blocked.delete(id)
    // A rotation that outlived its lease ends as if someone had navigated away.
    if (current && at >= current.expiresAt) blocked.add(current.signalId)
    if (blocked.size) suppressed.set(displayId, blocked)
    else suppressed.delete(displayId)
    let best: { signal: Signal; target: Target } | undefined
    for (const signal of active.values()) {
      if (blocked.has(signal.id) || !display) continue
      const target = display.targets.filter(item => item.resourceId === signal.resourceId && item.kind === signal.kind)
        .sort((left, right) => right.footprint - left.footprint || left.order - right.order)[0]
      if (!target) continue
      // Calendar events outrank media; between signals of one kind, the newer wins.
      const rank = (item: Signal) => [item.kind === 'calendarEvent' ? 1 : 0, item.since] as const
      if (best) {
        const [kind, since] = rank(signal)
        const [bestKind, bestSince] = rank(best.signal)
        if (kind < bestKind || (kind === bestKind && (since < bestSince || (since === bestSince && signal.id > best.signal.id)))) continue
      }
      best = { signal, target }
    }
    if (!best || !display) {
      if (!current) return
      rotations.delete(displayId)
      notify(displayId)
      return
    }
    const { signal, target } = best
    if (current && current.signalId === signal.id && current.revisionId === display.revisionId && current.pageId === target.pageId) return
    const { configuration } = display
    const exists = (pageId: string | undefined) => pageId !== undefined && configuration.pages.some(page => page.id === pageId)
    const manual = chosen.get(displayId)
    // Return to the page the display was on before the first rotation, or Home when that page is gone.
    const before = current ? current.returnPageId : manual?.pageId
    const returnPageId = exists(before) ? before! : configuration.homePageId ?? configuration.pageOrder[0] ?? configuration.pages[0]?.id
    if (!returnPageId) return
    rotations.set(displayId, {
      signalId: signal.id, kind: signal.kind, revisionId: display.revisionId, pageId: target.pageId, returnPageId,
      navigationId: randomUUID(), expiresAt: signal.endsAt ?? at + mediaLeaseMs,
    })
    notify(displayId)
  }

  async function evaluate() {
    const at = now()
    if (stale || at >= refreshAt) {
      stale = false
      targets = await readTargets(pool)
      refreshAt = at + targetsRefreshMs
    }
    observe(at)
    for (const displayId of new Set([...targets.displays.keys(), ...rotations.keys()])) {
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
    /** The navigation a display should follow now, if Smart rotate chose a page on its current revision. */
    navigation(displayId: string, revisionId: string, configuration: V1Configuration): V1Navigation | undefined {
      const rotation = rotations.get(displayId)
      if (!rotation || rotation.revisionId !== revisionId || rotation.expiresAt <= now()) return undefined
      const exists = (pageId: string) => configuration.pages.some(page => page.id === pageId)
      if (!exists(rotation.pageId) || !exists(rotation.returnPageId)) return undefined
      const { navigationId, pageId, returnPageId, expiresAt, kind } = rotation
      return { revisionId, navigationId, pageId, returnPageId, expiresAt: new Date(expiresAt).toISOString(), signal: kind }
    },
    /** Someone chose a page on the display: remember it, and stop the signals showing now from rotating it again. */
    manual(displayId: string, revisionId: string, pageId: string) {
      chosen.set(displayId, { revisionId, pageId })
      const blocked = suppressed.get(displayId) ?? new Set<string>()
      for (const signal of signals.values()) if (signal.active) blocked.add(signal.id)
      suppressed.set(displayId, blocked)
      if (rotations.delete(displayId)) notify(displayId)
    },
    /** How many displays Smart rotate is showing a page on, for diagnostics. */
    get rotating() { return rotations.size },
    async close() {
      stopped = true
      clearTimeout(timer)
      await running
    },
  }
}

export type SmartRotate = ReturnType<typeof createSmartRotate>

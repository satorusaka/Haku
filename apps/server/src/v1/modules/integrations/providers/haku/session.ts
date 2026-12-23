// Haku as a source of its own (HAK-607). It is one more provider session, so widgets, displays and Studio get its reports
// the way they get any other. It only reads while something shows them.
import { randomUUID } from 'node:crypto'
import { hakuCapabilities } from '@haku/contracts'
import type { ProviderResource } from '@haku/contracts'
import type { Pool } from 'pg'
import { subscribeStudio } from '../../../studio/changes.ts'
import type { ProviderEvent, ProviderSessionOutcome } from '../../provider-events.ts'
import { readHakuReports } from './reports.ts'
import type { HakuReleases } from './reports.ts'

export const hakuStatusEndpoint = 'haku-status://server'
/** The connection's identity. There is only one Haku to reach, so it never changes. */
export const hakuInstanceId = '5f0c7d1e-6a53-4f0e-9a5f-607607607607'

/** A resource's key is the capability it reports. */
const resources: ProviderResource[] = [
  { key: 'haku.status.v1', label: 'Haku status', capabilities: ['haku.status.v1'], icon: 'check_circle', order: 0 },
  { key: 'haku.integrations.v1', label: 'Integrations', capabilities: ['haku.integrations.v1'], icon: 'hub', order: 1 },
  { key: 'haku.displays.v1', label: 'Displays', capabilities: ['haku.displays.v1'], icon: 'tv_displays', order: 2 },
  { key: 'haku.updates.v1', label: 'Updates', capabilities: ['haku.updates.v1'], icon: 'deployed_code_update', order: 3 },
]
/** Displays go offline by the clock, not by an event, so it also looks this often. */
const defaultPollMs = 15_000
const settleMs = 250
const topics = new Set(['screen', 'display', 'displays', 'extensions', 'notifications'])

export type HakuStatusOptions = { releases: HakuReleases; pollMs?: number }
type Connection = {
  pool: Pool
  generation: string
  /** The keys of the resources something shows now. */
  used: () => Promise<Set<string>>
  onFollow: (keys: readonly string[]) => void
  onLive: (up: boolean) => void
  /** Hears when any other integration changes state. */
  watchIntegrations: (listen: () => void) => () => void
}

export async function connectHakuStatus(
  { pool, used, onFollow, onLive, watchIntegrations }: Connection, onUpdate: (update: ProviderEvent, signal: AbortSignal) => Promise<void>,
  { releases, pollMs = defaultPollMs }: HakuStatusOptions,
) {
  const closing = new AbortController()
  let finish!: (outcome: ProviderSessionOutcome) => void
  const closed = new Promise<ProviderSessionOutcome>(resolve => { finish = resolve })
  let seq = 0
  /** What each followed resource last reported. */
  const sent = new Map<string, string>()
  let settling: NodeJS.Timeout | undefined
  let reading = false
  let again = false

  async function report(baseline: boolean) {
    const keys = [...await used()].filter(key => hakuCapabilities.has(key))
    onFollow(keys)
    for (const key of sent.keys()) if (!keys.includes(key)) sent.delete(key)
    if (!keys.length) return
    const reports = await readHakuReports(pool, releases, new Set(keys))
    const reportedAt = new Date().toISOString()
    const observations = [...reports].flatMap(([key, value]) => {
      const text = JSON.stringify(value)
      if (sent.get(key) === text) return []
      sent.set(key, text)
      return [{ key, reportedAt, availability: 'ready' as const, capability: key, value }]
    })
    if (observations.length && !closing.signal.aborted) {
      await onUpdate({ type: 'observations', seq: ++seq, baseline, observations } as ProviderEvent, closing.signal)
    }
  }

  /** Reads again, or once more after the read under way. A failed read ends the session, and the lifecycle retries. */
  async function refresh() {
    if (closing.signal.aborted) return
    if (reading) { again = true; return }
    reading = true
    try {
      do { again = false; await report(false) } while (again && !closing.signal.aborted)
    } catch { end('offline') } finally { reading = false }
  }
  const soon = () => { settling ??= setTimeout(() => { settling = undefined; void refresh() }, settleMs).unref() }

  const stops = [
    watchIntegrations(soon),
    subscribeStudio(notices => { if (notices.some(notice => topics.has(notice.topic))) soon() }),
  ]
  const poll = setInterval(() => void refresh(), pollMs)
  poll.unref()

  function end(outcome: ProviderSessionOutcome) {
    if (closing.signal.aborted) return
    closing.abort()
    clearInterval(poll)
    clearTimeout(settling)
    for (const stop of stops) stop()
    finish(outcome)
  }

  try {
    // Changes that arrive meanwhile wait for the first report.
    reading = true
    await onUpdate({ type: 'ready', seq: ++seq, providerInstanceId: hakuInstanceId, capabilities: [...hakuCapabilities] } as ProviderEvent, closing.signal)
    const snapshotId = randomUUID()
    await onUpdate({ type: 'catalog.complete', seq: ++seq, snapshotId, resources }, closing.signal)
    onLive(true)
    await report(true)
    await onUpdate({ type: 'baseline.end', seq: ++seq, snapshotId } as ProviderEvent, closing.signal)
    reading = false
    if (again) soon()
  } catch (error) {
    end('offline')
    throw error
  }
  return { closed, invoke: () => false, close: () => end('stopped'), usageChanged: () => void refresh() }
}

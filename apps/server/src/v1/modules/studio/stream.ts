import { v1StudioClientSchema, v1StudioFrameMaxBytes, v1StudioOwnerTopics, v1StudioSubprotocol } from '@haku/contracts'
import type { V1StudioChange, V1StudioStreamFrame, V1StudioTopic } from '@haku/contracts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { WebSocket } from 'ws'
import { originOf, readCookie } from '../../address.ts'
import { V1Problem } from '../../problem.ts'
import { sessionCookie } from '../identity/http.ts'
import { currentSession } from '../identity/sessions.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { ResourceUse } from '../integrations/resource-use.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { readSpaceResourceValues } from '../spaces/resources.ts'
import { subscribeStudio, subscribeStudioRechecks, subscribeStudioValues, type StudioNotice } from './changes.ts'

// The Studio live connection (HAK-423, doc 00 in P-HAK-16): GET /api/v1/studio/stream. Frames say what changed and
// Studio reads the REST routes again, so access checks stay in the routes. The stream only decides who hears a topic.

const heartbeatMs = 15000
const coalesceMs = 250
const closeWaitMs = 250
/** Open Studio tabs per session; the oldest closes when another opens. */
export const studioTabsPerSession = 8
const socketLimit = 256
const idsPerTopic = 64
const topicsPerFrame = 32
/** Values frames per watched Space: at most one a second (doc 01, HAK-426). */
export const studioValuesMs = 1000
const valuesPerFrame = 256
/** Studio's only frame is a watch list; anything bigger is not Studio. */
const clientFrameMaxBytes = 4096
/** Close codes Studio reads: the session ended (sign in again), or a newer tab took this connection's place. */
export const studioClose = { sessionEnded: 4401, replaced: 4409 } as const

type Outgoing<T = V1StudioStreamFrame> = T extends V1StudioStreamFrame ? Omit<T, 'v' | 'seq'> : never
type Viewer = { accountId: string; sessionId: string; role: 'owner' | 'editor'; spaceIds: Set<string>; displayIds: Set<string> }

/** The session as the stream sees it: read only, so an open tab doesn't keep a session alive by itself. */
async function readViewer(pool: Pool, sessionId: string): Promise<Viewer | null> {
  const { rows: [row] } = await pool.query<{ accountId: string; role: 'owner' | 'editor'; spaceIds: string[]; displayIds: string[] }>(`
    SELECT account.id AS "accountId",
      CASE WHEN account.id = installation.owner_user_id THEN 'owner' ELSE 'editor' END AS role,
      ARRAY(SELECT membership.space_id::text FROM haku_v1.space_memberships AS membership
        JOIN haku_v1.spaces AS space ON space.id = membership.space_id AND NOT space.archived
        WHERE membership.account_id = account.id ORDER BY 1) AS "spaceIds",
      ARRAY(SELECT display.id::text FROM haku_v1.displays AS display JOIN haku_v1.space_memberships AS membership
        ON membership.space_id = display.space_id AND membership.account_id = account.id
        WHERE NOT display.archived ORDER BY 1) AS "displayIds"
    FROM haku_v1.human_sessions AS session
    JOIN haku_v1.accounts AS account ON account.id = session.account_id AND account.enabled
    JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE session.id = $1 AND session.expires_at > statement_timestamp()
      AND session.last_seen_at > statement_timestamp() - interval '12 hours'
  `, [sessionId])
  if (!row) return null
  return { accountId: row.accountId, sessionId, role: row.role, spaceIds: new Set(row.spaceIds), displayIds: new Set(row.displayIds) }
}

const ownerTopics = new Set<V1StudioTopic>(v1StudioOwnerTopics)
/** Topics whose ids are display ids, and those whose ids are Space ids, for an Editor's filter. */
const displayTopics = new Set<V1StudioTopic>(['display', 'screen', 'notifications'])
const spaceTopics = new Set<V1StudioTopic>(['displays', 'space', 'resources'])

/** What of a notice this viewer may hear, or null. Editors hear only their Spaces and never Owner-only topics. */
export function visibleTo(viewer: Viewer, notice: StudioNotice): V1StudioChange | null {
  const { topic, ids, audience } = notice
  if (audience && audience !== 'owner' && audience.accountId !== viewer.accountId) return null
  if (viewer.role === 'owner') return { topic, ids }
  if (audience === 'owner' || ownerTopics.has(topic)) return null
  const allowed = displayTopics.has(topic) ? viewer.displayIds : spaceTopics.has(topic) ? viewer.spaceIds : null
  if (!allowed || !ids.length) return { topic, ids }
  const kept = ids.filter(id => allowed.has(id))
  return kept.length ? { topic, ids: kept } : null
}

function sameAccess(a: Viewer, b: Viewer) {
  if (a.role !== b.role || a.spaceIds.size !== b.spaceIds.size) return false
  for (const id of a.spaceIds) if (!b.spaceIds.has(id)) return false
  return true
}

export function registerStudioStream(app: FastifyInstance, pool: Pool, changes: RuntimeChanges, observations?: ObservationCache, use?: ResourceUse) {
  const sockets = new Set<WebSocket>()
  /** Open connections per session, oldest first. */
  const bySession = new Map<string, { close: (code: number) => void }[]>()
  const authenticated = new WeakMap<FastifyRequest, Viewer>()

  app.get('/api/v1/studio/stream', {
    websocket: true,
    preValidation: async (request, reply) => {
      if (request.headers.origin !== originOf(request)) throw new V1Problem(403, 'ORIGIN_DENIED', 'Forbidden')
      const protocols = request.headers['sec-websocket-protocol']
      const offered = typeof protocols === 'string' ? protocols.split(',').map(value => value.trim()) : []
      if (!offered.includes(v1StudioSubprotocol)) {
        reply.header('Upgrade', 'websocket')
        reply.header('Sec-WebSocket-Protocol', v1StudioSubprotocol)
        throw new V1Problem(426, 'UNSUPPORTED_PROTOCOL', 'Upgrade Required')
      }
      const session = await currentSession(pool, readCookie(request, sessionCookie))
      if (!session) throw new V1Problem(401, 'SESSION_REQUIRED', 'Unauthorized')
      const viewer = await readViewer(pool, session.sessionId)
      if (!viewer) throw new V1Problem(401, 'SESSION_REQUIRED', 'Unauthorized')
      authenticated.set(request, viewer)
    },
  }, (socket, request) => {
    let viewer = authenticated.get(request)
    if (!viewer || sockets.size >= socketLimit) {
      socket.close(1013)
      return
    }
    sockets.add(socket)
    let seq = 0
    let stopped = false
    let flushTimer: NodeJS.Timeout | undefined
    let checking = false
    let checkAgain = false
    const pending = new Map<V1StudioTopic, Set<string> | 'all'>()
    /** Spaces whose values this tab shows, the resources with new reports for each, and when each last got a frame. */
    let watched = new Set<string>()
    const pendingValues = new Map<string, Set<string>>()
    const valuesSentAt = new Map<string, number>()
    const valuesTimers = new Map<string, NodeJS.Timeout>()

    const entry = { close }
    const siblings = bySession.get(viewer.sessionId) ?? []
    siblings.push(entry)
    bySession.set(viewer.sessionId, siblings)
    while (siblings.length > studioTabsPerSession) siblings[0]!.close(studioClose.replaced)

    function release() {
      if (stopped) return
      stopped = true
      unsubscribeStudio()
      unsubscribeRuntime()
      unsubscribeRechecks()
      unsubscribeValues()
      clearTimeout(flushTimer)
      for (const timer of valuesTimers.values()) clearTimeout(timer)
      clearInterval(pulse)
      const list = bySession.get(viewer!.sessionId)
      if (list) {
        const at = list.indexOf(entry)
        if (at >= 0) list.splice(at, 1)
        if (!list.length) bySession.delete(viewer!.sessionId)
      }
    }

    function close(code: number) {
      if (stopped) return
      release()
      socket.close(code)
      const deadline = setTimeout(() => socket.terminate(), closeWaitMs)
      deadline.unref()
      socket.once('close', () => clearTimeout(deadline))
    }

    function send(message: Outgoing) {
      if (stopped || socket.readyState !== WebSocket.OPEN) return
      if (seq === Number.MAX_SAFE_INTEGER) { close(1013); return }
      const payload = JSON.stringify({ v: 1, seq: seq + 1, ...message })
      if (socket.bufferedAmount + Buffer.byteLength(payload) > v1StudioFrameMaxBytes) { close(1013); return }
      seq++
      socket.send(payload, error => { if (error) close(1011) })
    }

    function flush() {
      flushTimer = undefined
      if (stopped || !pending.size) return
      const topics: V1StudioChange[] = [...pending].slice(0, topicsPerFrame)
        .map(([topic, ids]) => ({ topic, ids: ids === 'all' ? [] : [...ids] }))
      pending.clear()
      send({ type: 'changed', topics })
    }

    function queue(change: V1StudioChange) {
      const known = pending.get(change.topic)
      if (known === 'all') { /* already everything */ } else if (!change.ids.length) pending.set(change.topic, 'all')
      else {
        const ids = known ?? new Set<string>()
        for (const id of change.ids) ids.add(id)
        pending.set(change.topic, ids.size > idsPerTopic ? 'all' : ids)
      }
      flushTimer ??= setTimeout(flush, coalesceMs)
    }

    function scheduleValues(spaceId: string) {
      if (stopped || valuesTimers.has(spaceId)) return
      const wait = Math.max(0, (valuesSentAt.get(spaceId) ?? -Infinity) + studioValuesMs - Date.now())
      valuesTimers.set(spaceId, setTimeout(() => void flushValues(spaceId), wait))
    }

    async function flushValues(spaceId: string) {
      valuesTimers.delete(spaceId)
      const ids = pendingValues.get(spaceId)
      pendingValues.delete(spaceId)
      if (stopped || !ids?.size || !observations || !watched.has(spaceId)) return
      valuesSentAt.set(spaceId, Date.now())
      // Too many at once, or reports too big for a frame: Studio reads the list again instead.
      const reread = () => queue({ topic: 'resources', ids: [] })
      if (ids.size > valuesPerFrame) { reread(); return }
      let resources
      try { resources = await readSpaceResourceValues(pool, spaceId, [...ids], observations) } catch { close(1011); return }
      if (stopped || !watched.has(spaceId) || !resources.length) return
      if (Buffer.byteLength(JSON.stringify(resources)) > v1StudioFrameMaxBytes / 2) { reread(); return }
      send({ type: 'values', spaceId, resources })
    }

    async function watch(spaceIds: string[]) {
      const asked = [...new Set(spaceIds)]
      let allowed: string[]
      if (viewer!.role === 'owner') {
        const { rows } = await pool.query<{ id: string }>(
          'SELECT id::text FROM haku_v1.spaces WHERE id = ANY($1::uuid[]) AND NOT archived', [asked])
        allowed = rows.map(row => row.id)
      } else allowed = asked.filter(id => viewer!.spaceIds.has(id))
      if (stopped) return
      watched = new Set(allowed)
      if (watched.size) use?.studio()
      for (const spaceId of pendingValues.keys()) if (!watched.has(spaceId)) pendingValues.delete(spaceId)
    }

    function hear(notice: StudioNotice) {
      if (stopped) return
      const change = visibleTo(viewer!, notice)
      if (change) queue(change)
    }

    // Changes the display stream already hears (runtime/changes.ts) reach Studio too.
    const unsubscribeRuntime = changes.subscribe(change => {
      if (change.type === 'display') hear({ topic: 'display', ids: [change.id] })
      else if (change.type === 'space') hear({ topic: 'displays', ids: [change.id] })
      else if (change.type === 'household') hear({ topic: 'household', ids: [] })
      // Integrations reach Studio from the integration runtime and the audit log instead (studio/changes.ts), which
      // can tell a connection's state from a value report.
    })
    const unsubscribeStudio = subscribeStudio(notices => { for (const notice of notices) hear(notice) })
    const unsubscribeValues = subscribeStudioValues(resourceIds => {
      if (stopped) return
      for (const spaceId of watched) {
        const ids = pendingValues.get(spaceId) ?? new Set<string>()
        for (const id of resourceIds) ids.add(id)
        pendingValues.set(spaceId, ids)
        scheduleValues(spaceId)
      }
    })

    // Each heartbeat also checks the session and the account's access, so a sign-out or a Space change reaches the tab.
    async function beat(heartbeat = true) {
      if (stopped) return
      if (checking) { checkAgain = true; return }
      checking = true
      try {
        const next = await readViewer(pool, viewer!.sessionId)
        if (stopped) return
        if (!next) {
          send({ type: 'session.ended' })
          close(studioClose.sessionEnded)
          return
        }
        const changed = !sameAccess(viewer!, next)
        viewer = next
        if (changed && next.role === 'editor') watched = new Set([...watched].filter(id => next.spaceIds.has(id)))
        if (changed) send({ type: 'access' })
        else if (heartbeat) send({ type: 'heartbeat' })
        if (watched.size) use?.studio()
      } catch {
        close(1011)
      } finally {
        checking = false
        if (checkAgain) { checkAgain = false; void beat(false) }
      }
    }

    const unsubscribeRechecks = subscribeStudioRechecks(() => void beat(false))
    const pulse = setInterval(() => void beat(), heartbeatMs)
    // Studio's only frame is its watch list. Anything else ends the connection.
    let watching = Promise.resolve()
    socket.on('message', (data, binary) => {
      const text = binary ? null : String(data)
      if (text === null || Buffer.byteLength(text) > clientFrameMaxBytes) { close(1008); return }
      let frame
      try { frame = v1StudioClientSchema.safeParse(JSON.parse(text)) } catch { close(1008); return }
      if (!frame.success) { close(1008); return }
      const { spaceIds } = frame.data
      watching = watching.then(() => watch(spaceIds)).catch(() => close(1011))
    })
    socket.on('error', () => close(1011))
    socket.once('close', () => {
      release()
      sockets.delete(socket)
    })
    send({ type: 'sync' })
  })
  return () => sockets.size
}


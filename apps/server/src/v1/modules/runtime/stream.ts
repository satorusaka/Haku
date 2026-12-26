import { v1DisplayFrameMaxBytes, v1DisplaySettingsSubprotocol, v1DisplaySubprotocol } from '@haku/contracts'
import type { V1DisplayStreamFrame } from '@haku/contracts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { WebSocket } from 'ws'
import { originOf, readCookie } from '../../address.ts'
import { V1Problem } from '../../problem.ts'
import { displayCookie, readDisplaySession } from '../displays/pairings.ts'
import { readSettingsVersions } from '../displays/settings.ts'
import type { CommandNotice, RuntimeChanges } from './changes.ts'
import type { createRuntimeProjection } from './snapshot.ts'
import { frameIconLimit } from './icons.ts'

const heartbeatMs = 15000
const coalesceMs = 25
const sessionLimit = 32
const closeWaitMs = 250
const noticeLimit = 16
type Outgoing<T = V1DisplayStreamFrame> = T extends V1DisplayStreamFrame ? Omit<T, 'v' | 'seq'> : never

export function registerDisplayStream(
  app: FastifyInstance, pool: Pool, projection: ReturnType<typeof createRuntimeProjection>, changes: RuntimeChanges,
) {
  const sockets = new Set<WebSocket>()
  const authenticated = new WeakMap<FastifyRequest, Awaited<ReturnType<typeof readDisplaySession>>>()

  app.get('/api/v1/runtime/stream', {
    websocket: true,
    preValidation: async (request, reply) => {
      if (request.headers.origin !== originOf(request)) throw new V1Problem(403, 'ORIGIN_DENIED', 'Forbidden')
      const protocols = request.headers['sec-websocket-protocol']
      const offered = typeof protocols === 'string' ? protocols.split(',').map(value => value.trim()) : []
      if (!offered.includes(v1DisplaySubprotocol) && !offered.includes(v1DisplaySettingsSubprotocol)) {
        reply.header('Upgrade', 'websocket')
        reply.header('Sec-WebSocket-Protocol', v1DisplaySubprotocol)
        throw new V1Problem(426, 'UNSUPPORTED_PROTOCOL', 'Upgrade Required')
      }
      authenticated.set(request, await readDisplaySession(pool, readCookie(request, displayCookie)))
    },
  }, (socket, request) => {
    const actor = authenticated.get(request)
    if (!actor || sockets.size >= sessionLimit) {
      socket.close(1013)
      return
    }
    sockets.add(socket)
    const token = readCookie(request, displayCookie)
    const { displayId, pairingId } = actor
    const wantsSettings = socket.protocol === v1DisplaySettingsSubprotocol
    let seq = 0
    let stopped = false
    let pending = false
    let wantHeartbeat = false
    let reading = false
    let refresh: NodeJS.Timeout | undefined
    let navigationExpiry: NodeJS.Timeout | undefined
    let spaceId: string | undefined
    let integrationIds = new Set<string>()
    let latest: { revisionId: string | null; projectionVersion: number; digest: string; navigationId: string | null } | undefined
    let iconsSent = new Set<string>()
    let settingsSent: { version: number; householdVersion: number; photosVersion?: string } | undefined
    const notices: CommandNotice[] = []

    function release() {
      if (stopped) return
      stopped = true
      unsubscribe()
      clearTimeout(refresh)
      clearTimeout(navigationExpiry)
      clearInterval(pulse)
      notices.length = 0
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
      let payload = JSON.stringify({ v: 1, seq: seq + 1, ...message })
      if (Buffer.byteLength(payload) > v1DisplayFrameMaxBytes && message.type === 'state') {
        payload = JSON.stringify({
          v: 1, seq: seq + 1, type: 'sync', revisionId: message.revisionId, projectionVersion: message.projectionVersion,
        })
      }
      if (socket.bufferedAmount + Buffer.byteLength(payload) > v1DisplayFrameMaxBytes) { close(1013); return }
      seq++
      socket.send(payload, error => { if (error) close(1011) })
    }

    function schedule(heartbeat = false) {
      if (stopped) return
      wantHeartbeat ||= heartbeat
      pending = true
      if (refresh || reading) return
      refresh = setTimeout(() => void update(), coalesceMs)
    }

    async function update() {
      refresh = undefined
      pending = false
      const heartbeat = wantHeartbeat
      wantHeartbeat = false
      reading = true
      const pendingNotices = notices.splice(0)
      try {
        const current = await projection.read(token)
        if (stopped) return
        const { session, snapshot, configurationDigest } = current
        spaceId = session.spaceId
        integrationIds = new Set(current.integrationIds)
        const revisionId = session.activeRevisionId
        const projectionVersion = snapshot?.projectionVersion ?? 0
        const navigation = snapshot?.navigation
        const navigationId = navigation?.navigationId ?? null
        const cleared = latest?.navigationId != null && !navigation
        if (!latest || latest.revisionId !== revisionId || latest.digest !== configurationDigest || cleared) {
          send({ type: 'sync', revisionId, projectionVersion })
          // The display loads the snapshot next, which carries every drawing so far (HAK-300).
          iconsSent = new Set(Object.keys(snapshot?.icons ?? {}))
        } else if (snapshot && snapshot.projectionVersion !== latest.projectionVersion) {
          // Icons a report started using since then travel with the state (HAK-300).
          const added = Object.entries(snapshot.icons ?? {}).filter(([name]) => !iconsSent.has(name)).slice(0, frameIconLimit)
          for (const [name] of added) iconsSent.add(name)
          send({
            type: 'state', revisionId: snapshot.revisionId, projectionVersion, widgets: snapshot.widgets,
            ...(snapshot.members ? { members: snapshot.members } : {}), ...(added.length ? { icons: Object.fromEntries(added) } : {}),
          })
        } else if (heartbeat) {
          send({ type: 'heartbeat' })
        }
        if (navigation && latest?.navigationId !== navigationId) send({ type: 'navigation', ...navigation })
        clearTimeout(navigationExpiry)
        if (navigation && !stopped) {
          navigationExpiry = setTimeout(schedule, Math.max(0, Date.parse(navigation.expiresAt) - Date.now()))
          navigationExpiry.unref()
        }
        latest = { revisionId, projectionVersion, digest: configurationDigest, navigationId }
        // Settings apply without republishing (ADR-030), so they have their own frame. The first one is sent on connect.
        const settings = wantsSettings ? await readSettingsVersions(pool, displayId) : undefined
        if (stopped) return
        if (settings && (!settingsSent || settingsSent.version !== settings.version || settingsSent.householdVersion !== settings.householdVersion
          || settingsSent.photosVersion !== settings.photosVersion)) {
          send({ type: 'settings', ...settings })
          settingsSent = settings
        }
        for (const { revisionId: noticeRevision, commandId, outcome } of pendingNotices) {
          if (noticeRevision === revisionId) send({ type: 'command.result', revisionId, commandId, outcome })
        }
      } catch (error) {
        if (error instanceof V1Problem && error.status === 410) {
          send({ type: 'revoked', pairingId })
          close(1008)
        } else {
          close(1011)
        }
      } finally {
        reading = false
        if (pending) schedule()
      }
    }

    const unsubscribe = changes.subscribe(change => {
      if (change.type === 'reload') {
        if (change.displayId !== displayId || stopped || seq === 0) return false
        send({ type: 'reload' })
        return true
      }
      if (change.type === 'display' && change.id === displayId) schedule()
      if (change.type === 'household') schedule()
      if (change.type === 'space' && (!spaceId || change.id === spaceId)) schedule()
      if (change.type === 'integration' && (!latest || integrationIds.has(change.id))) schedule()
      if (change.type === 'command.result' && change.pairingId === pairingId) {
        if (notices.length >= noticeLimit) { close(1013); return }
        notices.push(change)
        schedule()
      }
    })
    const pulse = setInterval(() => schedule(true), heartbeatMs)
    socket.on('message', () => close(1008))
    socket.on('error', () => close(1011))
    socket.once('close', () => {
      release()
      sockets.delete(socket)
    })
    schedule()
  })
  return () => sockets.size
}

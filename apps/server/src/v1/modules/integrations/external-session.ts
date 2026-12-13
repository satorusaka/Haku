import { randomUUID } from 'node:crypto'
import { adapterV1FrameBytes, adapterV1FromHakuSchema } from '@haku/contracts'
import type { AdapterV1FromHaku, AdapterV1Invocation, V2CapabilityRegistry, adapterV1HouseholdSchema } from '@haku/contracts'
import type { z } from 'zod'
import { WebSocket } from 'ws'
import type { RawData } from 'ws'
import { AdapterProtocolError, createAdapterIngress } from './adapter-ingress.ts'
import { dialAdapterSocket } from './adapter-socket.ts'

const readyTimeoutMs = 5000
const baselineTimeoutMs = 30000
const heartbeatIntervalMs = 15000
const heartbeatTimeoutMs = 30000
const queueLimit = 32
const queuedByteLimit = 4 * adapterV1FrameBytes
const closeDeadlineMs = 250

export type AdapterSessionOutcome = 'stopped' | 'offline' | 'invalidCredentials' | 'incompatible' | 'overloaded'
type Incoming = NonNullable<ReturnType<ReturnType<typeof createAdapterIngress>['accept']>>
export type AdapterSessionUpdate = Exclude<Incoming, { type: 'ping' | 'pong' | 'resources.changed' }>
  | (Extract<Incoming, { type: 'resources.changed' }> & { sensorsOmitted?: number })
type WireFields<T = AdapterV1FromHaku> = T extends AdapterV1FromHaku ? Omit<T, 'v' | 'generation' | 'seq'> : never
/**
 * What Haku sends an adapter in `hello` for the extension it is linked to (ADR-016 amendment, 14 December 2026): the
 * household location when the extension asks for it, and the Owner's values for the adapter settings it declares.
 */
export type AdapterContext = { household?: z.infer<typeof adapterV1HouseholdSchema>; settings?: Record<string, string> }
type Connection = {
  integrationId: string
  generation: string
  endpoint: string
  credential: string
  /** The capabilities the connection may serve; standard ones when absent. */
  capabilities?: V2CapabilityRegistry
  /** Counts reports and events dropped for not matching their capability's schema. */
  onRejected?: (count: number) => void
  /** What the linked extension asks for in `hello`: the household location and the Owner's adapter settings. */
  context?: AdapterContext
}

export async function connectExternalAdapter(
  connection: Connection,
  onUpdate: (update: AdapterSessionUpdate, signal: AbortSignal) => Promise<void>,
  socketOptions?: Parameters<typeof dialAdapterSocket>[3],
) {
  const socket = await dialAdapterSocket('external', connection.endpoint, connection.credential, socketOptions)
  const { generation, integrationId } = connection
  const { accept } = createAdapterIngress(generation, connection.capabilities, connection.onRejected)
  const lifetime = new AbortController()
  const queue: Buffer[] = []
  let queuedBytes = 0
  let processing = false
  let outgoingSeq = 0
  let baseline = false
  let outcome: AdapterSessionOutcome | undefined
  let readyTimer: NodeJS.Timeout | undefined
  let baselineTimer: NodeJS.Timeout | undefined
  let heartbeat: NodeJS.Timeout | undefined
  let closingTimer: NodeJS.Timeout | undefined
  let waitingFor: { nonce: string; since: number } | undefined

  function stop(result: AdapterSessionOutcome) {
    if (outcome) return
    outcome = result
    clearTimeout(readyTimer)
    clearTimeout(baselineTimer)
    clearInterval(heartbeat)
    lifetime.abort()
    queue.length = 0
    queuedBytes = 0
  }

  function close(result: AdapterSessionOutcome, code: number) {
    if (outcome) return
    stop(result)
    if (socket.readyState === WebSocket.CLOSED) return
    socket.resume()
    socket.close(code)
    closingTimer = setTimeout(() => socket.terminate(), closeDeadlineMs)
    closingTimer.unref()
  }

  function send(body: WireFields) {
    if (outcome || socket.readyState !== WebSocket.OPEN) return false
    const frame = adapterV1FromHakuSchema.safeParse({ ...body, v: 1, generation, seq: outgoingSeq + 1 })
    if (!frame.success) return false
    const payload = JSON.stringify(frame.data)
    if (socket.bufferedAmount + Buffer.byteLength(payload) > adapterV1FrameBytes) {
      close('overloaded', 1013)
      return false
    }
    outgoingSeq++
    socket.send(payload, error => { if (error) close('offline', 1011) })
    return true
  }

  function pulse() {
    if (waitingFor) {
      if (performance.now() - waitingFor.since >= heartbeatTimeoutMs) close('offline', 1011)
      return
    }
    const nonce = randomUUID()
    if (send({ type: 'ping', nonce })) waitingFor = { nonce, since: performance.now() }
  }

  async function pump() {
    processing = true
    socket.pause()
    try {
      while (!outcome && queue.length) {
        const data = queue.shift()!
        queuedBytes -= data.length
        const update = accept(data)
        if (!update) continue
        if ('nonce' in update) {
          if (update.type === 'ping') send({ type: 'pong', nonce: update.nonce })
          else if (waitingFor?.nonce === update.nonce) waitingFor = undefined
          continue
        }
        if (update.type === 'ready') clearTimeout(readyTimer)
        await onUpdate(update, lifetime.signal)
        if (update.type === 'baseline.end' && !outcome) {
          baseline = true
          clearTimeout(baselineTimer)
        }
      }
    } catch (error) {
      if (error instanceof AdapterProtocolError) close('incompatible', error.closeCode)
      else close('offline', 1011)
    } finally {
      processing = false
      if (!outcome) socket.resume()
    }
  }

  const closed = new Promise<AdapterSessionOutcome>(resolve => {
    socket.once('close', () => {
      stop('offline')
      clearTimeout(closingTimer)
      resolve(outcome ?? 'offline')
    })
  })
  socket.on('error', () => close('offline', 1011))
  socket.once('unexpected-response', (_request, response) => {
    response.resume()
    close([401, 403].includes(response.statusCode ?? 0) ? 'invalidCredentials' : 'offline', 1011)
  })
  socket.once('open', () => {
    if (!send({ type: 'hello', integrationId, supportedMajors: [1], ...connection.context })) {
      close('incompatible', 1008)
      return
    }
    readyTimer = setTimeout(() => close('incompatible', 1008), readyTimeoutMs)
    baselineTimer = setTimeout(() => close('incompatible', 1008), baselineTimeoutMs)
    heartbeat = setInterval(pulse, heartbeatIntervalMs)
  })
  socket.on('message', (data: RawData, isBinary: boolean) => {
    if (outcome) return
    if (isBinary || !Buffer.isBuffer(data)) {
      close('incompatible', 1008)
      return
    }
    if (queue.length >= queueLimit || queuedBytes + data.length > queuedByteLimit) {
      close('overloaded', 1013)
      return
    }
    queue.push(data)
    queuedBytes += data.length
    if (!processing) void pump()
  })

  return {
    closed,
    invoke: (invocation: AdapterV1Invocation) => baseline
      && Date.parse(invocation.expiresAt) > Date.now()
      && send({ ...invocation, type: 'invoke' }),
    close: () => close('stopped', 1000),
  }
}

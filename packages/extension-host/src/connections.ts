// Host-managed connections for runtime modules (ADR-041): WebSocket and MQTT connections Haku holds open for the
// module (HAK-208), and bounded TCP and UDP exchanges (HAK-209). All of them go only to a device the Owner typed, on a
// declared protocol and port, through the same address checks, secret rules and rate budget as `ctx.fetch`.
// Messages that arrive are handed to the session, which delivers them to the module's `message` handler in batches.
import { createSocket } from 'node:dgram'
import { WebSocket } from 'ws'
import type { createBroker } from './broker.ts'
import { Refused, topicMatches } from './devices.ts'
import type { Destination } from './devices.ts'
import { startMqtt } from './mqtt.ts'
import type { RunnerLimits } from './protocol.ts'

export const connectionLimits = {
  /** Connections one module may hold open at once. */
  open: 4,
  /** The largest message Haku accepts from a device, and the largest the module may send. */
  messageBytes: 256 * 1024,
  sendBytes: 64 * 1024,
  /** The most an exchange may read, and its default. */
  exchangeBytes: 1024 * 1024,
  defaultExchangeBytes: 64 * 1024,
  keepAliveSeconds: 30,
  /** Reconnects back off from the first to the last delay. */
  retryMs: [1000, 60_000] as const,
}

export type ConnectionEvent = {
  connection: string
  type: 'open' | 'message' | 'closed' | 'dropped'
  topic?: string
  /** For `dropped`: how many messages Haku dropped because the module fell behind. */
  dropped?: number
  text?: string
  bytes?: number[]
  reason?: string
}
type Broker = ReturnType<typeof createBroker>
type Data = { text?: unknown; bytes?: unknown }
type Held = {
  name: string
  url: URL
  to: Destination
  options: { headers: Record<string, string>; protocols: string[]; username?: string; password?: string }
  filters: Set<string>
  wanted: boolean
  failures: number
  timer?: NodeJS.Timeout
  ws?: WebSocket
  mqtt?: ReturnType<typeof startMqtt>
}

const connectionName = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/
const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/
const handledHeader = /^(host|cookie|connection|content-length|transfer-encoding|upgrade|proxy-.*|keep-alive|te|trailer|sec-websocket-.*)$/i
const token = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/
const utf8 = new TextDecoder('utf-8', { fatal: true })

/** A message as the module reads it: text when it is valid UTF-8 (or the device said text), otherwise bytes. */
function payload(data: Buffer, binary?: boolean): Pick<ConnectionEvent, 'text' | 'bytes'> {
  if (binary !== true) {
    try { return { text: utf8.decode(data) } } catch { /* bytes */ }
  }
  return { bytes: [...data] }
}

export function createConnections(broker: Broker, limits: RunnerLimits, onEvent: (event: ConnectionEvent) => void) {
  const held = new Map<string, Held>()
  let exchanging = 0
  let stopped = false

  /** The module's data as bytes, with secret handles replaced in text for this destination only. */
  function encode(data: Data, destination: string, max: number) {
    let bytes: Buffer
    if (typeof data.text === 'string') bytes = Buffer.from(broker.substitute(data.text, destination), 'utf8')
    else if (Array.isArray(data.bytes)) {
      if (data.bytes.length > max || data.bytes.some(value => !Number.isInteger(value) || value < 0 || value > 255)) throw new Refused('Expected a list of bytes.')
      bytes = Buffer.from(data.bytes as number[])
    } else bytes = Buffer.alloc(0)
    if (bytes.length > max) throw new Refused(`The data is over ${max} bytes.`)
    return bytes
  }

  function topicAllowed(held: Held, filter: string, subscribing: boolean) {
    const declared = held.to.device?.topics ?? []
    if (/[+#]/.test(filter)) return subscribing && declared.includes(filter)
    return declared.some(entry => topicMatches(entry, filter))
  }

  async function connect(connection: Held) {
    const secure = connection.url.protocol === 'wss:' || connection.url.protocol === 'mqtts:'
    const socket = await broker.devices.open(connection.to, secure, limits.requestMs)
    if (stopped || !connection.wanted) {
      socket.destroy()
      return
    }
    const closed = (reason: string) => {
      connection.ws = undefined
      connection.mqtt = undefined
      if (stopped) return
      onEvent({ connection: connection.name, type: 'closed', reason: broker.redact(reason) })
      if (connection.wanted) retry(connection)
    }
    if (connection.url.protocol === 'ws:' || connection.url.protocol === 'wss:') {
      const ws = new WebSocket(connection.url, connection.options.protocols, {
        createConnection: () => socket, headers: connection.options.headers, maxPayload: connectionLimits.messageBytes,
        perMessageDeflate: false, followRedirects: false, handshakeTimeout: limits.requestMs,
      })
      // Listening before it opens: a server's greeting can arrive in the same packet as the handshake.
      ws.on('message', (data: Buffer, binary: boolean) => onEvent({ connection: connection.name, type: 'message', ...payload(data, binary) }))
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve())
        ws.once('unexpected-response', (_request, response) => {
          ws.terminate()
          reject(new Error(`${connection.url.host} answered ${response.statusCode} instead of opening a WebSocket.`))
        })
        ws.once('error', error => reject(new Error(`${connection.url.host}: ${(error as NodeJS.ErrnoException).code ?? error.message}`)))
      })
      ws.on('error', () => {})
      ws.on('close', code => closed(`The WebSocket closed (${code}).`))
      connection.ws = ws
    } else {
      let ready = false
      const mqtt = startMqtt(socket, {
        username: connection.options.username, password: connection.options.password, keepAliveSeconds: connectionLimits.keepAliveSeconds,
        maxPacketBytes: connectionLimits.messageBytes, timeoutMs: limits.requestMs,
      }, {
        message: (topic, data) => onEvent({ connection: connection.name, type: 'message', topic, ...payload(data) }),
        closed: reason => { if (ready) closed(reason) },
      })
      await mqtt.ready
      if (connection.filters.size) await mqtt.subscribe([...connection.filters])
      ready = true
      connection.mqtt = mqtt
    }
    connection.failures = 0
  }

  function retry(connection: Held) {
    const [first, last] = connectionLimits.retryMs
    const delay = Math.min(last, first * 2 ** connection.failures++)
    connection.timer = setTimeout(() => {
      if (stopped || !connection.wanted) return
      connect(connection).then(
        () => { if (connection.ws || connection.mqtt) onEvent({ connection: connection.name, type: 'open' }) },
        () => { if (!stopped && connection.wanted) retry(connection) },
      )
    }, delay)
    connection.timer.unref()
  }

  async function open(request: Record<string, unknown>) {
    const name = String(request.name ?? '')
    if (!connectionName.test(name)) throw new Refused('A connection name is 1 to 32 letters, digits, - or _.')
    if (held.has(name)) throw new Refused(`The ${name} connection is already open.`)
    if (held.size >= connectionLimits.open) throw new Refused(`An extension may hold ${connectionLimits.open} connections at once.`)
    const url = typeof request.url === 'string' ? URL.parse(request.url) : null
    if (!url || !['ws:', 'wss:', 'mqtt:', 'mqtts:'].includes(url.protocol)) throw new Refused('A connection is ws, wss, mqtt or mqtts.')
    broker.take()
    const to = await broker.devices.check(url, [])
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries((request.headers ?? {}) as Record<string, unknown>)) {
      if (!headerName.test(key)) throw new Refused(`Header ${key.slice(0, 64)} is not allowed.`)
      if (handledHeader.test(key)) continue
      const text = broker.substitute(String(value), to.destination)
      if (/[\r\n\0]/.test(text)) throw new Refused(`Header ${key} has a line break.`)
      headers[key] = text
    }
    const protocols = Array.isArray(request.protocols) ? request.protocols.map(String) : []
    if (protocols.length > 8 || protocols.some(entry => !token.test(entry))) throw new Refused('Invalid WebSocket protocols.')
    const credential = (value: unknown) => typeof value === 'string' ? broker.substitute(value, to.destination) : undefined
    const connection: Held = {
      name, url, to, filters: new Set(), wanted: true, failures: 0,
      options: { headers, protocols, username: credential(request.username), password: credential(request.password) },
    }
    for (const filter of Array.isArray(request.subscribe) ? request.subscribe.map(String) : []) {
      if (!url.protocol.startsWith('mqtt') || !topicAllowed(connection, filter, true)) throw new Refused(`The topic ${filter.slice(0, 256)} is not declared.`)
      connection.filters.add(filter)
    }
    held.set(name, connection)
    try { await connect(connection) } catch (error) {
      held.delete(name)
      throw error
    }
    return {}
  }

  function opened(request: Record<string, unknown>) {
    const connection = held.get(String(request.name ?? ''))
    if (!connection) throw new Refused(`There is no ${String(request.name ?? '').slice(0, 32)} connection.`)
    if (!connection.ws && !connection.mqtt) throw new Refused(`The ${connection.name} connection is reconnecting.`)
    return connection
  }

  async function exchange(request: Record<string, unknown>) {
    const url = typeof request.url === 'string' ? URL.parse(request.url) : null
    if (!url || !['tcp:', 'udp:'].includes(url.protocol)) throw new Refused('An exchange is tcp or udp.')
    if (exchanging >= limits.inFlight) throw new Refused('Too many exchanges in flight.')
    broker.take()
    exchanging++
    try {
      const to = await broker.devices.check(url, [])
      const data = encode(request as Data, to.destination, connectionLimits.sendBytes)
      const timeoutMs = Math.min(limits.requestMs, Math.max(1, Number(request.timeoutMs) || limits.requestMs))
      const maxBytes = Math.min(connectionLimits.exchangeBytes, Math.max(1, Number(request.maxBytes) || connectionLimits.defaultExchangeBytes))
      const binary = request.binary === true
      if (url.protocol === 'udp:') return { ...payload(await datagram(to, data, timeoutMs), binary), complete: true }
      const until = typeof request.until === 'string' && request.until ? Buffer.from(request.until.slice(0, 256), 'utf8') : undefined
      const { received, complete } = await stream(to, data, until, maxBytes, timeoutMs)
      return { ...payload(received, binary), complete }
    } finally { exchanging-- }
  }

  /** Writes the data, then reads until the marker, the device closes, the size limit or the time limit. */
  async function stream(to: Destination, data: Buffer, until: Buffer | undefined, maxBytes: number, timeoutMs: number) {
    const socket = await broker.devices.open(to, false, timeoutMs)
    return new Promise<{ received: Buffer; complete: boolean }>(resolve => {
      const chunks: Buffer[] = []
      let size = 0
      const finish = (complete: boolean) => {
        clearTimeout(timer)
        socket.destroy()
        resolve({ received: Buffer.concat(chunks).subarray(0, maxBytes), complete })
      }
      const timer = setTimeout(() => finish(false), timeoutMs)
      socket.on('data', (chunk: Buffer) => {
        chunks.push(chunk)
        size += chunk.length
        if (until && Buffer.concat(chunks).includes(until)) finish(true)
        else if (size >= maxBytes) finish(false)
      })
      socket.on('end', () => finish(!until))
      socket.on('error', () => finish(false))
      if (data.length) socket.write(data)
    })
  }

  /** Sends one datagram and waits for the first answer from the device. */
  function datagram(to: Destination, data: Buffer, timeoutMs: number) {
    const { address, port, family } = broker.devices.addressOf(to)
    return new Promise<Buffer>((resolve, reject) => {
      const socket = createSocket(family === 6 ? 'udp6' : 'udp4')
      const timer = setTimeout(() => {
        socket.close()
        reject(new Refused(`No answer from ${to.hostname} within ${timeoutMs} ms.`))
      }, timeoutMs)
      socket.once('message', message => {
        clearTimeout(timer)
        socket.close()
        resolve(message.subarray(0, connectionLimits.messageBytes))
      })
      socket.once('error', error => {
        clearTimeout(timer)
        socket.close()
        reject(new Error(`${to.hostname}: ${(error as NodeJS.ErrnoException).code ?? 'failed'}`))
      })
      socket.connect(port, address, () => socket.send(data))
    })
  }

  async function operate(request: Record<string, unknown>): Promise<object> {
    switch (request.op) {
      case 'open': return open(request)
      case 'exchange': return exchange(request)
      case 'close': {
        const connection = held.get(String(request.name ?? ''))
        if (!connection) return {}
        connection.wanted = false
        clearTimeout(connection.timer)
        connection.ws?.close()
        connection.mqtt?.close()
        held.delete(connection.name)
        return {}
      }
      case 'send': {
        const connection = opened(request)
        if (!connection.ws) throw new Refused(`${connection.name} is not a WebSocket.`)
        broker.take()
        const data = encode(request as Data, connection.to.destination, connectionLimits.sendBytes)
        connection.ws.send(data, { binary: typeof request.text !== 'string' })
        return {}
      }
      case 'publish': {
        const connection = opened(request)
        if (!connection.mqtt) throw new Refused(`${connection.name} is not an MQTT connection.`)
        const topic = String(request.topic ?? '')
        if (!topicAllowed(connection, topic, false)) throw new Refused(`The topic ${topic.slice(0, 256)} is not declared.`)
        broker.take()
        connection.mqtt.publish(topic, encode(request as Data, connection.to.destination, connectionLimits.sendBytes), request.retain === true)
        return {}
      }
      case 'subscribe': {
        const connection = opened(request)
        if (!connection.mqtt) throw new Refused(`${connection.name} is not an MQTT connection.`)
        const filters = Array.isArray(request.topics) ? request.topics.map(String) : []
        for (const filter of filters) if (!topicAllowed(connection, filter, true)) throw new Refused(`The topic ${filter.slice(0, 256)} is not declared.`)
        if (connection.filters.size + filters.length > 32) throw new Refused('A connection has at most 32 subscriptions.')
        broker.take()
        await connection.mqtt.subscribe(filters)
        for (const filter of filters) connection.filters.add(filter)
        return {}
      }
      default: throw new Refused('Unknown connection operation.')
    }
  }

  return {
    /** Answers a module's connection request as JSON: the result, or `{ error }`. Never echoes a secret value back. */
    async handle(raw: string) {
      try {
        if (stopped) throw new Refused('The extension is stopping.')
        return JSON.stringify(await operate(JSON.parse(raw) as Record<string, unknown>))
      } catch (error) {
        if (error instanceof Refused) broker.refuse(raw)
        return JSON.stringify({ error: broker.redact(error instanceof Error ? error.message : 'The connection failed.') })
      }
    },
    get open() { return held.size },
    closeAll() {
      stopped = true
      for (const connection of held.values()) {
        clearTimeout(connection.timer)
        connection.ws?.terminate()
        connection.mqtt?.close()
      }
      held.clear()
    },
  }
}

// Host-managed connections for runtime modules (ADR-041): WebSocket and MQTT connections Haku holds open for the
// module (HAK-208), and bounded TCP and UDP exchanges (HAK-209). All of them go only to a device the Owner typed, on a
// declared protocol and port, through the same address checks, secret rules and rate budget as `ctx.fetch`.
// Messages that arrive are handed to the session, which delivers them to the module's `message` handler in batches.
import { createSocket } from 'node:dgram'
import { WebSocket } from 'ws'
import { answerLimits, readAnswer, readLargeAnswer } from './answers.ts'
import type { Answer, AnswerRead, AnswerWanted } from './answers.ts'
import type { createBroker } from './broker.ts'
import { Refused, topicMatches } from './devices.ts'
import type { Destination } from './devices.ts'
import { startMqtt } from './mqtt.ts'
import { eventsPerCall } from './protocol.ts'
import type { RunnerLimits } from './protocol.ts'
import { createTurns } from './turns.ts'

export const connectionLimits = {
  /** Connections one module may hold open at once. */
  open: 4,
  /** The largest message Haku accepts from a device, and the largest the module may send. */
  messageBytes: 256 * 1024,
  sendBytes: 64 * 1024,
  /** The largest message Haku reads past on a connection opened with `skipLarge`. */
  skipBytes: 16 * 1024 * 1024,
  /** The most message data handed to the module in one call. */
  callBytes: 128 * 1024,
  /** Requests one connection may have waiting for an answer. */
  requests: 16,
  /** Pages kept for the module to read, over all its connections, and how long it may take over the next one. */
  keptBytes: 64 * 1024 * 1024,
  keepMs: 30_000,
  /** The most an exchange may read, and its default. */
  exchangeBytes: 1024 * 1024,
  defaultExchangeBytes: 64 * 1024,
  keepAliveSeconds: 30,
  /** Reconnects back off from the first to the last delay. */
  retryMs: [1000, 60_000] as const,
}

export type ConnectionEvent = {
  connection: string
  type: 'open' | 'message' | 'closed' | 'dropped' | 'skipped'
  topic?: string
  /** For `dropped`: how many messages Haku dropped because the module fell behind. */
  dropped?: number
  text?: string
  bytes?: number[]
  reason?: string
}

export const eventBytes = (event: ConnectionEvent) => event.type === 'message' ? event.text?.length ?? event.bytes?.length ?? 0 : 0

/**
 * How many of the waiting events one `message` call gets: at most `eventsPerCall`, and `connectionLimits.callBytes` of
 * messages unless the first alone is larger, since what a module says about them all has to fit one answer. What came
 * before a connection opened again is not handed over with what came after.
 */
export function eventsForCall(waiting: readonly ConnectionEvent[]) {
  let count = 0
  let bytes = 0
  while (count < Math.min(eventsPerCall, waiting.length)) {
    const size = eventBytes(waiting[count]!)
    if (count && (waiting[count]!.type === 'open' || bytes + size > connectionLimits.callBytes)) break
    bytes += size
    count++
  }
  return count
}
type Broker = ReturnType<typeof createBroker>
type Data = { text?: unknown; bytes?: unknown }
type Waiting = AnswerWanted & { settle: (read: Answer | Error) => void }
type Kept = { pages: (string | undefined)[]; left: number; bytes: number; timer: NodeJS.Timeout }
type Held = {
  name: string
  url: URL
  to: Destination
  protocols: string[]
  /** What it signs in with, secrets filled in. Asked again for every reconnect, since a sign-in's token changes. */
  credentials: () => Promise<{ headers: Record<string, string>; username?: string; password?: string }>
  filters: Set<string>
  wanted: boolean
  /** Why Haku itself is closing it. */
  closing?: string
  /** The largest answer the module expects here. Any other message keeps `messageBytes`. */
  answerBytes: number
  /** Leaves out a message over `messageBytes` that answers no request, instead of closing. */
  skipLarge: boolean
  nextId: number
  waiting: Map<number, Waiting>
  kept: Map<number, Kept>
  failures: number
  /** It opened once, so while it has no socket it is reconnecting. */
  established: boolean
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

/** With `pingMs`, a WebSocket that says nothing for two pings counts as closed, for a module whose values rely on it. */
export function createConnections(broker: Broker, limits: RunnerLimits, onEvent: (event: ConnectionEvent) => void, { pingMs }: { pingMs?: number } = {}) {
  const held = new Map<string, Held>()
  const exchanges = createTurns(limits.inFlight, limits.wallMs)
  let keptBytes = 0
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

  /** The same, with a current token first when the data carries the sign-in. Without one it doesn't wait, so data keeps its order. */
  async function encodeCurrent(data: Data, destination: string, max: number) {
    if (broker.carriesSignIn(data.text)) await broker.useSignIn()
    return encode(data, destination, max)
  }

  function topicAllowed(held: Held, filter: string, subscribing: boolean) {
    const declared = held.to.device?.topics ?? []
    if (/[+#]/.test(filter)) return subscribing && declared.includes(filter)
    return declared.some(entry => topicMatches(entry, filter))
  }

  function drop(connection: Held, id: number) {
    const kept = connection.kept.get(id)
    if (!kept) return
    clearTimeout(kept.timer)
    keptBytes -= kept.bytes
    connection.kept.delete(id)
  }

  /** Forgets what the module asked a connection that is gone. */
  function release(connection: Held) {
    for (const waiting of [...connection.waiting.values()]) waiting.settle(new Error(`The ${connection.name} connection closed before it answered.`))
    for (const id of [...connection.kept.keys()]) drop(connection, id)
  }

  /** Hands an answer to the request that waits for it. */
  function answered(connection: Held, found: AnswerRead) {
    if (!found) return false
    connection.waiting.get(found.id)?.settle('error' in found.read ? new Refused(found.read.error) : found.read)
    return true
  }

  function received(connection: Held, ws: WebSocket, data: Buffer, binary: boolean) {
    if (data.length > connectionLimits.messageBytes) {
      const tooLarge = () => {
        if (connection.skipLarge) return onEvent({ connection: connection.name, type: 'skipped', reason: 'The device sent a message over 256 KiB, and Haku left it out.' })
        connection.closing = 'The device sent a message over 256 KiB that answers no request.'
        ws.terminate()
      }
      if (!connection.waiting.size || binary) return tooLarge()
      const wanted = new Map([...connection.waiting].map(([id, { list, fields }]) => [id, { list, fields }]))
      void readLargeAnswer({ bytes: data, waiting: wanted }).then(found => { if (!answered(connection, found) && connection.ws === ws) tooLarge() })
      return
    }
    if (connection.waiting.size && !binary && answered(connection, readAnswer(data.toString('utf8'), connection.waiting))) return
    onEvent({ connection: connection.name, type: 'message', ...payload(data, binary) })
  }

  async function connect(connection: Held) {
    const secure = connection.url.protocol === 'wss:' || connection.url.protocol === 'mqtts:'
    const { headers, username, password } = await connection.credentials()
    const socket = await broker.devices.open(connection.to, secure, limits.requestMs)
    if (stopped || !connection.wanted) {
      socket.destroy()
      return
    }
    const closed = (reason: string) => {
      connection.ws = undefined
      connection.mqtt = undefined
      release(connection)
      if (stopped) return
      onEvent({ connection: connection.name, type: 'closed', reason: broker.redact(connection.closing ?? reason) })
      connection.closing = undefined
      if (connection.wanted) retry(connection)
    }
    if (connection.url.protocol === 'ws:' || connection.url.protocol === 'wss:') {
      const ws = new WebSocket(connection.url, connection.protocols, {
        createConnection: () => socket, headers, maxPayload: Math.max(connection.answerBytes, connection.skipLarge ? connectionLimits.skipBytes : connectionLimits.messageBytes),
        perMessageDeflate: false, followRedirects: false, handshakeTimeout: limits.requestMs,
      })
      // Listening before it opens: a server's greeting can arrive in the same packet as the handshake.
      ws.on('message', (data: Buffer, binary: boolean) => received(connection, ws, data, binary))
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve())
        ws.once('unexpected-response', (_request, response) => {
          ws.terminate()
          reject(new Error(`${connection.url.host} answered ${response.statusCode} instead of opening a WebSocket.`))
        })
        ws.once('error', error => reject(new Error(`${connection.url.host}: ${(error as NodeJS.ErrnoException).code ?? error.message}`)))
      })
      ws.on('error', error => {
        if ((error as NodeJS.ErrnoException).code === 'WS_ERR_UNSUPPORTED_MESSAGE_LENGTH') connection.closing = 'The device sent a message larger than this connection takes.'
      })
      if (pingMs) {
        let unanswered = 0
        const heard = () => { unanswered = 0 }
        ws.on('pong', heard)
        ws.on('message', heard)
        const ping = setInterval(() => {
          if (unanswered++ < 2) return ws.ping()
          connection.closing = 'The device stopped answering.'
          ws.terminate()
        }, pingMs)
        ws.on('close', () => clearInterval(ping))
      }
      ws.on('close', code => closed(`The WebSocket closed (${code}).`))
      connection.ws = ws
    } else {
      let ready = false
      const mqtt = startMqtt(socket, {
        username, password, keepAliveSeconds: connectionLimits.keepAliveSeconds,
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
    connection.established = true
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
    const given = Object.entries((request.headers ?? {}) as Record<string, unknown>).map(([key, value]) => [key, String(value)] as const)
    async function credentials() {
      if (broker.carriesSignIn(...given.map(([, value]) => value), request.username, request.password)) await broker.useSignIn()
      const headers: Record<string, string> = {}
      for (const [key, value] of given) {
        if (!headerName.test(key)) throw new Refused(`Header ${key.slice(0, 64)} is not allowed.`)
        if (handledHeader.test(key)) continue
        const text = broker.substitute(value, to.destination)
        if (/[\r\n\0]/.test(text)) throw new Refused(`Header ${key} has a line break.`)
        headers[key] = text
      }
      const credential = (value: unknown) => typeof value === 'string' ? broker.substitute(value, to.destination) : undefined
      return { headers, username: credential(request.username), password: credential(request.password) }
    }
    const protocols = Array.isArray(request.protocols) ? request.protocols.map(String) : []
    if (protocols.length > 8 || protocols.some(entry => !token.test(entry))) throw new Refused('Invalid WebSocket protocols.')
    const answerBytes = request.answerBytes === undefined ? connectionLimits.messageBytes : Number(request.answerBytes)
    if (!Number.isInteger(answerBytes) || answerBytes < 1 || answerBytes > answerLimits.answerBytes) throw new Refused('answerBytes is at most 32 MiB.')
    const connection: Held = {
      name, url, to, filters: new Set(), wanted: true, failures: 0, established: false, answerBytes, skipLarge: request.skipLarge === true, nextId: 1, waiting: new Map(), kept: new Map(),
      protocols, credentials,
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

  /** Sends a request with an id of Haku's own and waits for the message that carries it back. */
  async function ask(request: Record<string, unknown>) {
    const connection = opened(request)
    const { ws } = connection
    if (!ws) throw new Refused(`${connection.name} is not a WebSocket.`)
    if (connection.waiting.size >= connectionLimits.requests) throw new Refused(`${connection.name} has ${connectionLimits.requests} requests waiting already.`)
    let body: unknown
    try { body = JSON.parse(String(request.text)) } catch { /* refused below */ }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refused('A request is a JSON object.')
    if ('id' in body) throw new Refused('Haku sets the id of a request.')
    const list = typeof request.list === 'string' ? request.list : undefined
    const fields = Array.isArray(request.fields) ? request.fields.map(String) : undefined
    if ((list?.length ?? 0) > 256 || (fields?.length ?? 0) > 64) throw new Refused('A request names a list by a path of up to 256 characters, and up to 64 fields.')
    broker.take()
    const id = connection.nextId++
    const data = await encodeCurrent({ text: JSON.stringify({ id, ...body }) }, connection.to.destination, connectionLimits.sendBytes)
    if (connection.ws !== ws) throw new Refused(`The ${connection.name} connection is reconnecting.`)
    const timeoutMs = Math.min(limits.requestMs, Math.max(1, Number(request.timeoutMs) || limits.requestMs))
    const { answer, pages, total, skipped } = await new Promise<Answer>((resolve, reject) => {
      const settle = (read: Answer | Error) => {
        clearTimeout(timer)
        connection.waiting.delete(id)
        if (read instanceof Error) reject(read)
        else resolve(read)
      }
      const timer = setTimeout(() => settle(new Error(`No answer from ${connection.name} within ${timeoutMs} ms.`)), timeoutMs)
      connection.waiting.set(id, { list, fields, settle })
      ws.send(data, { binary: false })
    })
    if (pages.length) {
      const bytes = pages.reduce((sum, page) => sum + page.length, 0)
      if (keptBytes + bytes > connectionLimits.keptBytes) throw new Refused('Too many answers are waiting to be read: read the pages of one before asking for the next.')
      keptBytes += bytes
      connection.kept.set(id, { pages, left: pages.length, bytes, timer: keepTimer(connection, id) })
    }
    return `{"id":${id},"answer":${answer},"total":${total},"skipped":${skipped},"pages":${pages.length}}`
  }

  function keepTimer(connection: Held, id: number) {
    return setTimeout(() => drop(connection, id), connectionLimits.keepMs).unref()
  }

  /** One page of an answer's list. Each is read once, then forgotten. */
  function readPage(request: Record<string, unknown>) {
    const connection = held.get(String(request.name ?? ''))
    const id = Number(request.id)
    const page = Number(request.page)
    const kept = connection?.kept.get(id)
    const items = kept?.pages[page]
    if (!connection || !kept || items === undefined) throw new Refused('That page was already read, or waited too long.')
    kept.pages[page] = undefined
    clearTimeout(kept.timer)
    if (--kept.left === 0) drop(connection, id)
    else kept.timer = keepTimer(connection, id)
    return `{"items":${items}}`
  }

  async function exchange(request: Record<string, unknown>) {
    const url = typeof request.url === 'string' ? URL.parse(request.url) : null
    if (!url || !['tcp:', 'udp:'].includes(url.protocol)) throw new Refused('An exchange is tcp or udp.')
    broker.take()
    return exchanges.run(async () => {
      const to = await broker.devices.check(url, [])
      const data = await encodeCurrent(request as Data, to.destination, connectionLimits.sendBytes)
      const timeoutMs = Math.min(limits.requestMs, Math.max(1, Number(request.timeoutMs) || limits.requestMs))
      const maxBytes = Math.min(connectionLimits.exchangeBytes, Math.max(1, Number(request.maxBytes) || connectionLimits.defaultExchangeBytes))
      const binary = request.binary === true
      if (url.protocol === 'udp:') return { ...payload(await datagram(to, data, timeoutMs), binary), complete: true }
      const until = typeof request.until === 'string' && request.until ? Buffer.from(request.until.slice(0, 256), 'utf8') : undefined
      const { received, complete } = await stream(to, data, until, maxBytes, timeoutMs)
      return { ...payload(received, binary), complete }
    })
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

  async function operate(request: Record<string, unknown>): Promise<object | string> {
    switch (request.op) {
      case 'open': return open(request)
      case 'exchange': return exchange(request)
      case 'request': return ask(request)
      case 'page': return readPage(request)
      case 'close': {
        const connection = held.get(String(request.name ?? ''))
        if (!connection) return {}
        connection.wanted = false
        clearTimeout(connection.timer)
        connection.ws?.close()
        connection.mqtt?.close()
        held.delete(connection.name)
        release(connection)
        return {}
      }
      case 'send': {
        const connection = opened(request)
        if (!connection.ws) throw new Refused(`${connection.name} is not a WebSocket.`)
        broker.take()
        const { ws } = connection
        const data = await encodeCurrent(request as Data, connection.to.destination, connectionLimits.sendBytes)
        if (connection.ws !== ws) throw new Refused(`The ${connection.name} connection is reconnecting.`)
        ws.send(data, { binary: typeof request.text !== 'string' })
        return {}
      }
      case 'publish': {
        const connection = opened(request)
        if (!connection.mqtt) throw new Refused(`${connection.name} is not an MQTT connection.`)
        const topic = String(request.topic ?? '')
        if (!topicAllowed(connection, topic, false)) throw new Refused(`The topic ${topic.slice(0, 256)} is not declared.`)
        broker.take()
        const data = await encodeCurrent(request as Data, connection.to.destination, connectionLimits.sendBytes)
        opened(request).mqtt?.publish(topic, data, request.retain === true)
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
        const answer = await operate(JSON.parse(raw) as Record<string, unknown>)
        return typeof answer === 'string' ? answer : JSON.stringify(answer)
      } catch (error) {
        if (error instanceof Refused) broker.refuse(raw)
        return JSON.stringify({ error: broker.redact(error instanceof Error ? error.message : 'The connection failed.') })
      }
    },
    get open() { return held.size },
    /** Whether there is a connection and none is reconnecting. */
    get up() {
      const established = [...held.values()].filter(connection => connection.established)
      return established.length > 0 && established.every(connection => connection.ws || connection.mqtt)
    },
    closeAll() {
      stopped = true
      exchanges.clear()
      for (const connection of held.values()) {
        clearTimeout(connection.timer)
        release(connection)
        connection.ws?.terminate()
        connection.mqtt?.close()
      }
      held.clear()
    },
  }
}

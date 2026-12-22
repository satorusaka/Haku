// A small MQTT 3.1.1 client for host-managed connections (ADR-041, HAK-208). It runs over a socket the device checks
// already opened, subscribes at QoS 0, publishes at QoS 0 and answers QoS 1 and 2 deliveries, so a broker never
// waits on the module. Packets over the size limit close the connection.
import { randomBytes } from 'node:crypto'
import type { Socket } from 'node:net'

const text = (value: string) => {
  const bytes = Buffer.from(value, 'utf8')
  if (bytes.length > 65_535) throw new Error('An MQTT string is over 65535 bytes.')
  return Buffer.concat([Buffer.from([bytes.length >> 8, bytes.length & 255]), bytes])
}

function packet(header: number, ...parts: Buffer[]) {
  const body = Buffer.concat(parts)
  const length: number[] = []
  let remaining = body.length
  do {
    let digit = remaining % 128
    remaining = Math.floor(remaining / 128)
    if (remaining > 0) digit |= 128
    length.push(digit)
  } while (remaining > 0)
  return Buffer.concat([Buffer.from([header, ...length]), body])
}

export type MqttOptions = { username?: string; password?: string; keepAliveSeconds: number; maxPacketBytes: number; timeoutMs: number }
export type MqttHandlers = { message: (topic: string, payload: Buffer) => void; closed: (reason: string) => void }

export function startMqtt(socket: Socket, options: MqttOptions, handlers: MqttHandlers) {
  let buffer = Buffer.alloc(0)
  let nextId = 1
  let ended = false
  let awaitingPong = false
  const subscriptions = new Map<number, { resolve: () => void; reject: (error: Error) => void }>()
  let connected: { resolve: () => void; reject: (error: Error) => void } | undefined

  const write = (data: Buffer) => { if (!ended) socket.write(data) }
  const end = (reason: string) => {
    if (ended) return
    ended = true
    clearInterval(keepAlive)
    clearTimeout(connectTimer)
    connected?.reject(new Error(reason))
    for (const waiting of subscriptions.values()) waiting.reject(new Error(reason))
    subscriptions.clear()
    socket.destroy()
    handlers.closed(reason)
  }
  const keepAlive = setInterval(() => {
    if (awaitingPong) return end('The MQTT broker stopped answering.')
    awaitingPong = true
    write(Buffer.from([0xc0, 0]))
  }, options.keepAliveSeconds * 1000)
  keepAlive.unref()

  function read(header: number, body: Buffer) {
    const kind = header >> 4
    if (kind === 2) {
      const code = body[1]
      if (code === 0) connected?.resolve()
      else connected?.reject(new Error(code === 4 || code === 5 ? 'The MQTT broker refused the username or password.' : `The MQTT broker refused the connection (${code}).`))
      connected = undefined
    } else if (kind === 3) {
      const qos = (header >> 1) & 3
      const length = body.readUInt16BE(0)
      const topic = body.subarray(2, 2 + length).toString('utf8')
      let at = 2 + length
      if (qos > 0) {
        const id = body.subarray(at, at + 2)
        at += 2
        write(Buffer.concat([Buffer.from([qos === 1 ? 0x40 : 0x50, 2]), id]))
      }
      handlers.message(topic, body.subarray(at))
    } else if (kind === 6) write(Buffer.concat([Buffer.from([0x70, 2]), body.subarray(0, 2)]))
    else if (kind === 9) {
      const id = body.readUInt16BE(0)
      const waiting = subscriptions.get(id)
      subscriptions.delete(id)
      if ([...body.subarray(2)].some(code => code === 0x80)) waiting?.reject(new Error('The MQTT broker refused a subscription.'))
      else waiting?.resolve()
    } else if (kind === 13) awaitingPong = false
  }

  socket.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 2) {
      let length = 0
      let multiplier = 1
      let at = 1
      let complete = false
      for (; at < Math.min(buffer.length, 5); at++) {
        length += (buffer[at] & 127) * multiplier
        multiplier *= 128
        if ((buffer[at] & 128) === 0) {
          complete = true
          at++
          break
        }
      }
      if (!complete) {
        if (buffer.length >= 5) return end('The MQTT broker sent a malformed packet.')
        return
      }
      if (length > options.maxPacketBytes) return end(`An MQTT message is over ${options.maxPacketBytes} bytes.`)
      if (buffer.length < at + length) {
        if (buffer.length > options.maxPacketBytes + 5) return end(`An MQTT message is over ${options.maxPacketBytes} bytes.`)
        return
      }
      const header = buffer[0]
      const body = buffer.subarray(at, at + length)
      buffer = buffer.subarray(at + length)
      try { read(header, body) } catch { return end('The MQTT broker sent a malformed packet.') }
    }
  })
  socket.on('close', () => end('The MQTT broker closed the connection.'))
  socket.on('error', () => end('The MQTT connection failed.'))

  const connectTimer = setTimeout(() => end(`The MQTT broker did not answer within ${options.timeoutMs} ms.`), options.timeoutMs)
  const ready = new Promise<void>((resolve, reject) => { connected = { resolve: () => { clearTimeout(connectTimer); resolve() }, reject } })
  ready.catch(() => {})
  const flags = 0x02 | (options.username !== undefined ? 0x80 : 0) | (options.password !== undefined ? 0x40 : 0)
  write(packet(0x10, text('MQTT'), Buffer.from([4, flags, options.keepAliveSeconds >> 8, options.keepAliveSeconds & 255]),
    text(`haku-${randomBytes(8).toString('hex')}`),
    ...(options.username !== undefined ? [text(options.username)] : []),
    ...(options.password !== undefined ? [text(options.password)] : [])))

  return {
    ready,
    subscribe(filters: string[]) {
      const id = nextId++ & 0xffff || 1
      const done = new Promise<void>((resolve, reject) => subscriptions.set(id, { resolve, reject }))
      write(packet(0x82, Buffer.from([id >> 8, id & 255]), ...filters.map(filter => Buffer.concat([text(filter), Buffer.from([0])]))))
      return done
    },
    publish(topic: string, payload: Buffer, retain: boolean) {
      write(packet(0x30 | (retain ? 1 : 0), text(topic), payload))
    },
    close() {
      write(Buffer.from([0xe0, 0]))
      end('Closed by the extension.')
    },
  }
}

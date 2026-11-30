// An offline adapter for the contributions example. It speaks the Haku adapter protocol and serves made-up
// contribution calendars for two people, so the extension can be tried without a GitHub account.
//   HAKU_CONTRIB_TOKEN=... HAKU_CONTRIB_PROVIDER_ID=<uuid> node examples/extension-contributions/adapter.mjs
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'

const protocol = 'haku.adapter.v1'
export const capability = 'example.contributions.calendar.v1'
const people = [{ key: 'octocat', label: 'octocat' }, { key: 'hubot', label: 'hubot' }]
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const day = 24 * 60 * 60 * 1000

/** A small seeded generator, so each person keeps a believable calendar until it is refreshed. */
function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32
  }
}

/** 53 weeks of days ending today, oldest first, with quieter weekends. */
export function calendarReport(login, seed, today = new Date()) {
  const next = random(seed)
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  const days = Array.from({ length: 371 }, (_, index) => {
    const date = new Date(end - (370 - index) * day)
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6
    const busy = next()
    const count = busy < (weekend ? 0.7 : 0.25) ? 0 : Math.floor(next() * (weekend ? 4 : 12))
    return { date: date.toISOString().slice(0, 10), count }
  })
  return { login, total: days.reduce((sum, item) => sum + item.count, 0), days }
}

/** Starts the adapter. It accepts one bearer token and serves `/adapter` on the given port. */
export function startAdapter({ token, providerInstanceId, port = 8080, host = '0.0.0.0' }) {
  if (!token || token.length > 4096 || /\s/u.test(token) || !uuid.test(providerInstanceId ?? '')) {
    throw new Error('Set a bearer token and a stable provider UUID.')
  }
  const hash = value => createHash('sha256').update(value).digest()
  const expected = hash('Bearer ' + token)
  const seeds = new Map(people.map((person, index) => [person.key, 1000 + index]))
  const server = createServer((_request, response) => { response.writeHead(404).end() })
  const adapter = new WebSocketServer({
    noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false,
    handleProtocols: offered => offered.has(protocol) ? protocol : false,
  })

  server.on('upgrade', (request, socket, head) => {
    const fail = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    if (request.url !== '/adapter') return fail('404 Not Found')
    if (!timingSafeEqual(hash(request.headers.authorization ?? ''), expected)) return fail('401 Unauthorized')
    if (!request.headers['sec-websocket-protocol']?.split(/\s*,\s*/u).includes(protocol)) return fail('400 Bad Request')
    if (adapter.clients.size >= 4) return fail('503 Service Unavailable')
    adapter.handleUpgrade(request, socket, head, connection => adapter.emit('connection', connection))
  })

  adapter.on('connection', socket => {
    let generation
    let incoming = 0
    let outgoing = 0
    const handshake = setTimeout(() => socket.terminate(), 5000)
    socket.on('error', () => socket.terminate())
    socket.once('close', () => clearTimeout(handshake))
    const send = body => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 256 * 1024) { socket.terminate(); return }
      socket.send(JSON.stringify({ v: 1, generation, seq: ++outgoing, ...body }))
    }
    const observe = keys => send({ type: 'observations', observations: keys.map(key => ({
      key, capability, reportedAt: new Date().toISOString(), availability: 'ready', value: calendarReport(key, seeds.get(key)),
    })) })

    socket.on('message', (raw, binary) => {
      if (binary) { socket.close(1008); return }
      let frame
      try { frame = JSON.parse(raw.toString()) }
      catch { socket.close(1008); return }
      if (frame?.v !== 1 || !Number.isSafeInteger(frame.seq) || frame.seq !== incoming + 1) { socket.close(1008); return }
      if (!generation) {
        if (frame.type !== 'hello' || !uuid.test(frame.generation) || !uuid.test(frame.integrationId)
          || !Array.isArray(frame.supportedMajors) || frame.supportedMajors.length !== 1 || frame.supportedMajors[0] !== 1) {
          socket.close(1008)
          return
        }
        generation = frame.generation
        incoming = frame.seq
        clearTimeout(handshake)
        const snapshotId = randomUUID()
        send({ type: 'ready', major: 1, adapterName: 'Example contributions', adapterVersion: '1.0.0', providerInstanceId, capabilities: [capability] })
        send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: people.map(person => ({ ...person, capabilities: [capability] })) })
        observe(people.map(person => person.key))
        send({ type: 'baseline.end', snapshotId })
        return
      }
      if (frame.generation !== generation) { socket.close(1008); return }
      incoming = frame.seq
      if (frame.type === 'ping' && uuid.test(frame.nonce)) {
        send({ type: 'pong', nonce: frame.nonce })
      } else if (frame.type === 'invoke' && uuid.test(frame.invocationId)) {
        // Refresh "fetches" a new calendar: report it first, then answer, so the display shows the new data as the
        // action settles.
        if (frame.capability === capability && frame.action === 'refresh' && seeds.has(frame.key)) {
          seeds.set(frame.key, seeds.get(frame.key) + 1)
          observe([frame.key])
          send({ type: 'result', invocationId: frame.invocationId, outcome: 'accepted' })
        } else {
          send({ type: 'result', invocationId: frame.invocationId, outcome: 'declined' })
        }
      } else {
        socket.close(1008)
      }
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve({
      port: server.address().port,
      close: () => new Promise(done => {
        for (const socket of adapter.clients) socket.terminate()
        adapter.close()
        server.close(() => done())
      }),
    }))
  })
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const running = await startAdapter({
    token: process.env.HAKU_CONTRIB_TOKEN, providerInstanceId: process.env.HAKU_CONTRIB_PROVIDER_ID,
    port: Number(process.env.HAKU_CONTRIB_PORT ?? 8080), host: process.env.HAKU_CONTRIB_HOST ?? '0.0.0.0',
  })
  console.log(`Example contributions adapter on ws://<host>:${running.port}/adapter`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void running.close() })
}

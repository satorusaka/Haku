// A fixture adapter for the standard media and calendar capabilities (HAK-130). It speaks the Haku adapter protocol
// and serves one media player and one calendar that a test or rehearsal drives by hand: start or pause playback,
// skip tracks, and add an event that starts soon. Smart rotate (ADR-026) is built and rehearsed against it.
//   HAKU_FIXTURE_TOKEN=... HAKU_FIXTURE_PROVIDER_ID=<uuid> node examples/media-calendar/adapter.mjs
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'

const protocol = 'haku.adapter.v1'
export const media = 'media.playback.v1'
export const calendar = 'calendar.events.v1'
export const resources = [
  { key: 'media.living-room', label: 'Living room speaker', capabilities: [media] },
  { key: 'calendar.family', label: 'Family', capabilities: [calendar] },
]
const tracks = [
  { title: 'Morning Light', artist: 'The Fixtures', album: 'Test Pattern', duration: 214 },
  { title: 'Second Signal', artist: 'The Fixtures', album: 'Test Pattern', duration: 187 },
  { title: 'Quiet Hours', artist: 'The Fixtures', album: 'Test Pattern', duration: 242 },
]
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const supports = { play: true, pause: true, next: true, previous: true, setVolume: true }

/**
 * Starts the adapter. It accepts one bearer token and serves `/adapter` on the given port. The returned controls
 * change the player and the calendar; each change is reported to every connection as an observation and a
 * `changed` event. With `controls: true`, the same changes are also served over HTTP under `/fixture/`.
 */
export function startAdapter({ token, providerInstanceId, port = 8080, host = '0.0.0.0', controls = false, now = () => Date.now() }) {
  if (!token || token.length > 4096 || /\s/u.test(token) || !uuid.test(providerInstanceId ?? '')) {
    throw new Error('Set a bearer token and a stable provider UUID.')
  }
  const hash = value => createHash('sha256').update(value).digest()
  const expected = hash('Bearer ' + token)
  const authorized = header => timingSafeEqual(hash(header ?? ''), expected)
  const player = { state: 'idle', track: 0, position: 0, positionAt: now(), volume: 30 }
  let events = []
  const connections = new Set()

  /** Where playback is now, in seconds. */
  const position = () => player.state === 'playing'
    ? Math.min(tracks[player.track].duration, player.position + (now() - player.positionAt) / 1000)
    : player.position
  function mediaReport() {
    if (player.state === 'idle') {
      return { state: 'idle', title: null, artist: null, album: null, source: 'Fixture', artwork: null,
        duration: null, position: null, positionAt: null, volume: player.volume, supports }
    }
    const { title, artist, album, duration } = tracks[player.track]
    return { state: player.state, title, artist, album, source: 'Fixture', artwork: `fixture://artwork/${player.track}`,
      duration, position: Math.round(position() * 100) / 100, positionAt: new Date(now()).toISOString(), volume: player.volume, supports }
  }
  /** Upcoming events: those not yet over, earliest first, at most 20 in the next 24 hours. */
  function calendarReport() {
    const at = now()
    events = events.filter(event => Date.parse(event.end) > at)
    return { events: events.filter(event => Date.parse(event.start) < at + 24 * 3600_000)
      .sort((left, right) => Date.parse(left.start) - Date.parse(right.start)).slice(0, 20) }
  }
  const valueFor = key => key === 'media.living-room' ? mediaReport() : calendarReport()
  const capabilityFor = key => key === 'media.living-room' ? media : calendar

  function publish(key, event = true) {
    const value = valueFor(key)
    const reportedAt = new Date(now()).toISOString()
    for (const connection of connections) {
      connection.send({ type: 'observations', observations: [{ key, capability: capabilityFor(key), reportedAt, availability: 'ready', value }] })
      if (event) connection.send({ type: 'event', key, eventId: randomUUID(), occurredAt: reportedAt, name: 'changed', capability: capabilityFor(key), value })
    }
  }
  function setPlayer(change) {
    player.position = position()
    Object.assign(player, change, { positionAt: now() })
    publish('media.living-room')
  }
  const fixture = {
    /** Starts playing, from the current track or the given one. */
    play(track = player.track) { setPlayer({ state: 'playing', track: track % tracks.length, ...(player.state === 'idle' || track !== player.track ? { position: 0 } : {}) }) },
    pause() { if (player.state === 'playing') setPlayer({ state: 'paused' }) },
    /** Stops playback and clears the track, as a player does when it is switched off. */
    stop() { setPlayer({ state: 'idle', position: 0 }) },
    skip(by) { if (player.state !== 'idle') setPlayer({ track: (player.track + by + tracks.length) % tracks.length, position: 0 }) },
    setVolume(volume) { setPlayer({ volume }) },
    /** Adds an event that starts in `inSeconds` and lasts `minutes`. */
    addEvent({ title = 'Fixture event', inSeconds = 0, minutes = 30, allDay = false } = {}) {
      const start = now() + inSeconds * 1000
      events.push({ title, start: new Date(start).toISOString(), end: new Date(start + minutes * 60_000).toISOString(), allDay, calendar: 'Family' })
      publish('calendar.family')
    },
    clearEvents() { events = []; publish('calendar.family') },
    report: valueFor,
  }

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://fixture').pathname
    if (!controls || !path.startsWith('/fixture/')) return response.writeHead(404).end()
    if (!authorized(request.headers.authorization)) return response.writeHead(401).end()
    if (request.method !== 'PUT') return response.writeHead(405).end()
    const query = new URL(request.url ?? '/', 'http://fixture').searchParams
    const actions = {
      '/fixture/media/play': () => fixture.play(),
      '/fixture/media/pause': () => fixture.pause(),
      '/fixture/media/stop': () => fixture.stop(),
      '/fixture/calendar/event': () => fixture.addEvent({
        title: query.get('title') ?? undefined, inSeconds: Number(query.get('inSeconds') ?? 0), minutes: Number(query.get('minutes') ?? 30),
      }),
      '/fixture/calendar/clear': () => fixture.clearEvents(),
    }
    if (!Object.hasOwn(actions, path)) return response.writeHead(404).end()
    actions[path]()
    response.writeHead(204).end()
  })
  const adapter = new WebSocketServer({
    noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false,
    handleProtocols: offered => offered.has(protocol) ? protocol : false,
  })

  server.on('upgrade', (request, socket, head) => {
    const fail = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    if (request.url !== '/adapter') return fail('404 Not Found')
    if (!authorized(request.headers.authorization)) return fail('401 Unauthorized')
    if (!request.headers['sec-websocket-protocol']?.split(/\s*,\s*/u).includes(protocol)) return fail('400 Bad Request')
    if (adapter.clients.size >= 4) return fail('503 Service Unavailable')
    adapter.handleUpgrade(request, socket, head, connection => adapter.emit('connection', connection))
  })

  adapter.on('connection', socket => {
    let generation
    let incoming = 0
    let outgoing = 0
    const handshake = setTimeout(() => socket.terminate(), 5000)
    const send = body => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 256 * 1024) { socket.terminate(); return }
      socket.send(JSON.stringify({ v: 1, generation, seq: ++outgoing, ...body }))
    }
    const connection = { send }
    socket.on('error', () => socket.terminate())
    socket.once('close', () => { clearTimeout(handshake); connections.delete(connection) })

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
        const reportedAt = new Date(now()).toISOString()
        send({ type: 'ready', major: 1, adapterName: 'Media and calendar fixture', adapterVersion: '1.0.0', providerInstanceId, capabilities: [media, calendar] })
        send({ type: 'catalog', snapshotId, batch: 0, final: true, resources })
        send({ type: 'observations', observations: resources.map(({ key }) => ({
          key, capability: capabilityFor(key), reportedAt, availability: 'ready', value: valueFor(key),
        })) })
        send({ type: 'baseline.end', snapshotId })
        connections.add(connection)
        return
      }
      if (frame.generation !== generation) { socket.close(1008); return }
      incoming = frame.seq
      if (frame.type === 'ping' && uuid.test(frame.nonce)) {
        send({ type: 'pong', nonce: frame.nonce })
      } else if (frame.type === 'invoke' && uuid.test(frame.invocationId)) {
        // Each action reports the new state first, then the answer, as a provider that confirms through its own
        // state does. An action the player can't take now is declined.
        const playing = player.state !== 'idle'
        const actions = {
          play: () => { fixture.play(); return true },
          pause: () => player.state === 'playing' && (fixture.pause(), true),
          next: () => playing && (fixture.skip(1), true),
          previous: () => playing && (fixture.skip(-1), true),
          setVolume: () => Number.isInteger(frame.args?.volume) && frame.args.volume >= 0 && frame.args.volume <= 100
            && (fixture.setVolume(frame.args.volume), true),
        }
        const ours = frame.key === 'media.living-room' && frame.capability === media && Object.hasOwn(actions, frame.action)
        send({ type: 'result', invocationId: frame.invocationId, outcome: ours && actions[frame.action]() ? 'accepted' : 'declined' })
      } else {
        socket.close(1008)
      }
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve({
      ...fixture,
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
    token: process.env.HAKU_FIXTURE_TOKEN, providerInstanceId: process.env.HAKU_FIXTURE_PROVIDER_ID,
    port: Number(process.env.HAKU_FIXTURE_PORT ?? 8080), host: process.env.HAKU_FIXTURE_HOST ?? '0.0.0.0', controls: true,
  })
  console.log(`Media and calendar fixture on ws://<host>:${running.port}/adapter`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void running.close() })
}

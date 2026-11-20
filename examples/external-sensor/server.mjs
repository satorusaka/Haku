import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'

const protocol = 'haku.adapter.v1'
const capability = 'sensor.number.v1'
const key = 'sample.temperature'
const token = process.env.HAKU_SAMPLE_TOKEN
const providerInstanceId = process.env.HAKU_SAMPLE_PROVIDER_ID
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
if (!token || token.length > 4096 || /\s/u.test(token) || !uuid.test(providerInstanceId ?? '')) {
  throw new Error('Set a bearer token and a stable provider UUID.')
}
const hash = value => createHash('sha256').update(value).digest()
const expected = hash('Bearer ' + token)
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
  let reports
  socket.on('error', () => socket.terminate())
  socket.once('close', () => {
    clearTimeout(handshake)
    clearInterval(reports)
  })
  const send = body => {
    if (socket.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 256 * 1024) { socket.terminate(); return }
    socket.send(JSON.stringify({ v: 1, generation, seq: ++outgoing, ...body }))
  }
  const report = value => send({ type: 'observations', observations: [{
    key, capability, reportedAt: new Date().toISOString(), availability: 'ready', value: { value, unit: '°C' },
  }] })
  socket.on('message', (raw, binary) => {
    if (binary) { socket.close(1008); return }
    let frame
    try { frame = JSON.parse(raw.toString()) }
    catch { socket.close(1008); return }
    if (frame?.v !== 1 || !Number.isSafeInteger(frame.seq) || frame.seq !== incoming + 1) {
      socket.close(1008)
      return
    }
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
      send({ type: 'ready', major: 1, adapterName: 'Example sensor', adapterVersion: '1.0.0', providerInstanceId, capabilities: [capability] })
      send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: [{ key, label: 'Example temperature', capabilities: [capability] }] })
      report(21.5)
      send({ type: 'baseline.end', snapshotId })
      let next = 21.6
      reports = setInterval(() => { report(next); next = next === 21.6 ? 21.5 : 21.6 }, 15000)
      return
    }
    if (frame.generation !== generation) { socket.close(1008); return }
    incoming = frame.seq
    if (frame.type === 'ping' && uuid.test(frame.nonce)) send({ type: 'pong', nonce: frame.nonce })
    else if (frame.type === 'invoke' && uuid.test(frame.invocationId)) send({ type: 'result', invocationId: frame.invocationId, outcome: 'declined' })
    else socket.close(1008)
  })
})

server.listen(8080, '0.0.0.0')
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    for (const socket of adapter.clients) socket.terminate()
    adapter.close()
    server.close()
  })
}

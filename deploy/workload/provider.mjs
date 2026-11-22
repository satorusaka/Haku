import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'

const token = process.env.HAKU_WORKLOAD_TOKEN
if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Set the disposable provider token.')
const capability = 'light.power.v1'
const protocol = 'haku.adapter.v1'
const keyFor = index => `light.fixture-${String(index).padStart(3, '0')}`
const providers = Array.from({ length: 5 }, (_, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index + 1}`,
  sockets: new Set(), values: Array(100).fill(false), cursor: 0, sent: 0, offline: false,
}))
const resources = Array.from({ length: 100 }, (_, index) => ({
  key: keyFor(index), label: `Fixture light ${String(index).padStart(3, '0')}`, capabilities: [capability],
}))
const report = (provider, index, reportedAt) => ({
  key: keyFor(index), capability, reportedAt, availability: 'ready', value: { isOn: provider.values[index] },
})
const server = createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) return response.writeHead(401).end()
  if (request.method === 'PUT' && (request.url === '/fixture/offline' || request.url === '/fixture/online')) {
    const provider = providers[0]
    provider.offline = request.url === '/fixture/offline'
    if (provider.offline) for (const connection of provider.sockets) connection.socket.terminate()
    return response.writeHead(204).end()
  }
  if (request.method === 'GET' && request.url === '/fixture/stats') {
    return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(providers.map(provider => ({
      sent: provider.sent, offline: provider.offline, connected: provider.sockets.size,
    }))))
  }
  if (request.method === 'GET' && request.url === '/fixture/clock') {
    return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ now: Date.now() }))
  }
  response.writeHead(404).end()
})
const websocket = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false })
server.on('upgrade', (request, socket, head) => {
  const index = /^\/adapter\/([0-4])$/.exec(request.url)?.[1]
  const provider = providers[index]
  if (!provider || request.headers.authorization !== `Bearer ${token}` || request.headers['sec-websocket-protocol'] !== protocol) {
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
  }
  if (provider.offline) return socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
  websocket.handleUpgrade(request, socket, head, active => connect(active, provider))
})

function connect(socket, provider) {
  let generation
  let incoming = 0
  let outgoing = 0
  const deadline = setTimeout(() => socket.terminate(), 5000)
  const connection = {
    socket,
    send(body) {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 256 * 1024) return socket.terminate()
      socket.send(JSON.stringify({ v: 1, generation, seq: ++outgoing, ...body }))
    },
  }
  const { send } = connection
  socket.on('error', () => socket.terminate())
  socket.once('close', () => { clearTimeout(deadline); provider.sockets.delete(connection) })
  socket.on('message', raw => {
    let frame
    try { frame = JSON.parse(raw.toString()) } catch { return socket.close(1008) }
    if (frame.v !== 1 || frame.seq !== ++incoming) return socket.close(1008)
    if (!generation) {
      if (frame.type !== 'hello') return socket.close(1008)
      generation = frame.generation
      clearTimeout(deadline)
      const snapshotId = randomUUID()
      send({ type: 'ready', major: 1, adapterName: 'Haku load fixture', adapterVersion: '1.0.0',
        providerInstanceId: provider.id, capabilities: [capability] })
      send({ type: 'catalog', snapshotId, batch: 0, final: true, resources })
      const time = new Date().toISOString()
      send({ type: 'observations', observations: resources.map((_, index) => report(provider, index, time)) })
      send({ type: 'baseline.end', snapshotId })
      provider.sockets.add(connection)
      return
    }
    if (frame.generation !== generation) return socket.close(1008)
    if (frame.type === 'ping') return send({ type: 'pong', nonce: frame.nonce })
    if (frame.type === 'invoke') {
      const index = resources.findIndex(resource => resource.key === frame.key)
      if (index < 0 || frame.action !== 'setPower' || typeof frame.args?.isOn !== 'boolean') {
        return send({ type: 'result', invocationId: frame.invocationId, outcome: 'declined' })
      }
      provider.values[index] = frame.args.isOn
      const observations = [report(provider, index, new Date().toISOString())]
      for (const connection of provider.sockets) connection.send({ type: 'observations', observations })
      send({ type: 'result', invocationId: frame.invocationId, outcome: 'accepted' })
      return
    }
    socket.close(1008)
  })
}

let next = 0
setInterval(() => {
  const provider = providers[next++ % providers.length]
  if (provider.offline || !provider.sockets.size) return
  const index = provider.cursor++ % 20
  provider.values[index] = !provider.values[index]
  const observations = [report(provider, index, new Date().toISOString())]
  for (const socket of provider.sockets) socket.send({ type: 'observations', observations })
  provider.sent++
}, 100)

server.listen(8080, '0.0.0.0')

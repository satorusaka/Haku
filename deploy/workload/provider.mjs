// Five stand-in Home Assistant servers with 100 lights each, on ports 8081 to 8085, and the controls the workload
// drives them with on 8080.
import { createServer } from 'node:http'
import { fakeHomeAssistant } from '../../apps/server/test-support/fake-ha-v1.mjs'

const token = process.env.HAKU_WORKLOAD_TOKEN
if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Set the disposable provider token.')
const lights = 100
const hex = (provider, light) => `${provider}${String(light).padStart(3, '0')}`.padStart(32, '0')
const entity = index => `light.fixture_${String(index).padStart(3, '0')}`
let clock = 0
/** Later than every earlier report, even within one millisecond: Haku drops a state no newer than the last. */
const now = () => {
  clock = Math.max(Date.now() * 1000, clock + 1)
  return new Date(Math.floor(clock / 1000)).toISOString().replace('Z', String(clock % 1000).padStart(3, '0') + '+00:00')
}

const providers = await Promise.all(Array.from({ length: 5 }, async (_, id) => {
  const server = await fakeHomeAssistant({ after: () => {} }, '0.0.0.0', 8081 + id)
  const provider = { server, cursor: 0, sent: 0 }
  server.credential = token
  server.accountId = '2b9e1f7ac3d84e55b6a0d1c2e3f4a5b' + id
  server.states = Array.from({ length: lights }, (_, index) => ({
    entity_id: entity(index), state: 'off', last_updated: now(), attributes: { friendly_name: `Fixture light ${String(index).padStart(3, '0')}` },
  }))
  server.registry = server.states.map(({ entity_id }, index) => ({ id: hex(id + 1, index), entity_id, disabled_by: null }))
  server.serviceReply = call => {
    const index = server.states.findIndex(state => state.entity_id === call.target?.entity_id)
    if (index < 0 || !['turn_on', 'turn_off'].includes(call.service)) return { success: false, error: { code: 'not_found' } }
    set(provider, index, call.service === 'turn_on')
    return { success: true, result: {} }
  }
  return provider
}))

function set({ server }, index, isOn) {
  const previous = server.states[index]
  server.states[index] = { ...previous, state: isOn ? 'on' : 'off', last_updated: now() }
  server.stateChange(previous.entity_id, server.states[index], previous)
}

let next = 0
setInterval(() => {
  const provider = providers[next++ % providers.length]
  if (provider.server.offline || !provider.server.connections()) return
  const index = provider.cursor++ % 20
  set(provider, index, provider.server.states[index].state === 'off')
  provider.sent++
}, 100)

createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) return response.writeHead(401).end()
  const json = value => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value))
  if (request.method === 'PUT' && (request.url === '/fixture/offline' || request.url === '/fixture/online')) {
    const { server } = providers[0]
    server.offline = request.url === '/fixture/offline'
    if (server.offline) server.disconnect()
    return response.writeHead(204).end()
  }
  if (request.method === 'GET' && request.url === '/fixture/stats') {
    return json(providers.map(({ server, sent }) => ({ sent, offline: server.offline, connected: server.connections() })))
  }
  if (request.method === 'GET' && request.url === '/fixture/clock') return json({ now: Date.now() })
  response.writeHead(404).end()
}).listen(8080, '0.0.0.0')

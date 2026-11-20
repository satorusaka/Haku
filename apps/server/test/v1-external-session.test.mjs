import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { adapterV1FromHakuSchema } from '@haku/contracts'
import { connectExternalAdapter } from '../src/v1/modules/integrations/external-session.ts'

const privateAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address
const fixtureRequired = { skip: privateAddress ? false : 'a private IPv4 interface is required for the local socket fixture', timeout: 10000 }

async function fixture(t, onSession) {
  const hostname = 'adapter.test'
  const credential = 'disposable-adapter-credential'
  const integrationId = randomUUID()
  const generation = randomUUID()
  const server = createServer()
  const adapter = new WebSocketServer({ noServer: true })
  t.after(async () => {
    for (const client of adapter.clients) client.terminate()
    await new Promise(resolve => adapter.close(resolve))
    await new Promise(resolve => server.close(resolve))
  })
  server.on('upgrade', (request, socket, head) => {
    if (request.url === '/denied') {
      socket.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n')
      return
    }
    assert.equal(request.headers.authorization, 'Bearer ' + credential)
    adapter.handleUpgrade(request, socket, head, onSession)
  })
  server.listen(0, privateAddress)
  await once(server, 'listening')
  const endpoint = 'ws://' + hostname + ':' + server.address().port
  return {
    integrationId,
    generation,
    connect: (onUpdate, path = '/') => connectExternalAdapter({ integrationId, generation, credential, endpoint: endpoint + path },
      onUpdate, { privateDockerHosts: new Set([hostname]), lookupAll: async () => [{ address: privateAddress, family: 4 }] }),
  }
}

const ready = { type: 'ready', major: 1, adapterName: 'Fixture', adapterVersion: '1.0', providerInstanceId: randomUUID(),
  capabilities: ['light.power.v1'] }
const light = { key: 'light.kitchen', label: 'Kitchen light', capabilities: ready.capabilities }

test('v1 external adapter consumes updates in order and admits invocations after baseline', fixtureRequired, async t => {
  const catalogStarted = Promise.withResolvers()
  const unblockCatalog = Promise.withResolvers()
  const baseline = Promise.withResolvers()
  const commandResult = Promise.withResolvers()
  const receivedPong = Promise.withResolvers()
  const updates = []
  const wire = []
  const snapshotId = randomUUID()
  const nonce = randomUUID()
  const invocation = { invocationId: randomUUID(), key: light.key, capability: 'light.power.v1', action: 'setPower',
    args: { isOn: true }, expiresAt: '2099-01-01T00:00:00Z' }
  const peer = await fixture(t, socket => {
    let seq = 0
    const send = body => socket.send(JSON.stringify({ ...body, v: 1, generation: peer.generation, seq: ++seq }))
    socket.on('message', data => {
      const message = adapterV1FromHakuSchema.parse(JSON.parse(data.toString()))
      wire.push(message.type)
      if (message.type === 'hello') {
        assert.equal(message.integrationId, peer.integrationId)
        assert.equal(message.seq, 1)
        send(ready)
        send({ type: 'catalog', batch: 0, final: true, snapshotId, resources: [light] })
        send({ type: 'observations', observations: [{ key: light.key, capability: 'light.power.v1', reportedAt: '2026-01-01T00:00:00Z',
          availability: 'ready', value: { isOn: false } }] })
        send({ type: 'baseline.end', snapshotId })
        send({ type: 'ping', nonce })
      }
      if (message.type === 'pong') receivedPong.resolve(message.nonce)
      if (message.type === 'invoke') {
        assert.equal(message.invocationId, invocation.invocationId)
        assert.deepEqual(message.args, { isOn: true })
        send({ type: 'result', invocationId: message.invocationId, outcome: 'accepted' })
      }
    })
  })
  let receivedSignal
  const session = await peer.connect(async (update, signal) => {
    receivedSignal = signal
    updates.push(update)
    if (update.type === 'catalog.complete') {
      catalogStarted.resolve()
      await unblockCatalog.promise
    }
    if (update.type === 'baseline.end') baseline.resolve()
    if (update.type === 'result') commandResult.resolve(update)
  })
  t.after(() => session.close())
  await catalogStarted.promise
  assert.deepEqual(updates.map(update => update.type), ['ready', 'catalog.complete'])
  assert.equal(session.invoke(invocation), false)
  unblockCatalog.resolve()
  await baseline.promise
  assert.equal(await receivedPong.promise, nonce)
  assert.equal(session.invoke({ ...invocation, expiresAt: '2020-01-01T00:00:00Z' }), false)
  assert.equal(session.invoke(invocation), true)
  assert.equal((await commandResult.promise).outcome, 'accepted')
  assert.deepEqual(wire, ['hello', 'pong', 'invoke'])
  assert.deepEqual(updates.map(update => update.type), ['ready', 'catalog.complete', 'observations', 'baseline.end', 'result'])
  assert.equal(updates[2].baseline, true)
  session.close()
  assert.equal(await session.closed, 'stopped')
  assert.equal(receivedSignal.aborted, true)
  assert.equal(session.invoke(invocation), false)
})

test('v1 external adapter sanitizes handshake failures and closes incompatible sessions', fixtureRequired, async t => {
  const peer = await fixture(t, socket => {
    socket.once('message', () => {
      socket.send(JSON.stringify({ ...ready, v: 1, generation: peer.generation, seq: 2 }))
    })
  })
  const received = []
  const connect = path => peer.connect(async update => { received.push(update) }, path)
  const denied = await connect('/denied')
  assert.equal(await denied.closed, 'invalidCredentials')
  const incompatible = await connect('/')
  assert.equal(await incompatible.closed, 'incompatible')
  assert.deepEqual(received, [])
})

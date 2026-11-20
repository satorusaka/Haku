import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { adapterV1Subprotocol } from '@haku/contracts'
import { dialAdapterSocket, resolveAdapterEndpoint } from '../src/v1/modules/integrations/adapter-socket.ts'

const privateDockerHosts = new Set(['adapter.test'])
const resolves = (...addresses) => async () => addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 }))

test('v1 adapter endpoint policy checks schemes and every address before dialing', async () => {
  const invalid = { reason: 'invalidEndpoint' }
  const restricted = { reason: 'restrictedEndpoint' }
  const https = await resolveAdapterEndpoint('home-assistant', 'https://ha.test/base', { lookupAll: resolves('192.168.1.12') })
  assert.equal(https.url.href, 'wss://ha.test/base/api/websocket')
  assert.equal(https.address.address, '192.168.1.12')
  const http = await resolveAdapterEndpoint('home-assistant', 'http://10.0.0.2:8123/base/')
  assert.equal(http.url.href, 'ws://10.0.0.2:8123/base/api/websocket')
  assert.equal((await resolveAdapterEndpoint('home-assistant', 'http://[fd00::4]:8123')).address.family, 6)
  await assert.rejects(resolveAdapterEndpoint('home-assistant', 'http://203.0.113.1'), restricted)
  await assert.rejects(resolveAdapterEndpoint('home-assistant', 'https://169.254.169.254'), restricted)
  await assert.rejects(resolveAdapterEndpoint('home-assistant', 'http://2130706433'), restricted)
  await assert.rejects(resolveAdapterEndpoint('home-assistant', 'https://[::ffff:127.0.0.1]'), restricted)
  await assert.rejects(resolveAdapterEndpoint('home-assistant', 'https://[fe80::1]'), restricted)
  await assert.rejects(resolveAdapterEndpoint('external', 'wss://ha.test/ws?secret=secret'), invalid)
  await assert.rejects(resolveAdapterEndpoint('external', 'wss://foo:bar@ha.test/ws'), invalid)
  await assert.rejects(resolveAdapterEndpoint('external', 'https://ha.test/ws'), invalid)
  await assert.rejects(resolveAdapterEndpoint('external', 'ws+unix:///local.sock'), invalid)
  await assert.rejects(resolveAdapterEndpoint('external', 'ws://adapter.test', { lookupAll: resolves('10.0.0.10') }), restricted)
  await assert.rejects(resolveAdapterEndpoint('external', 'ws://10.0.0.10', { privateDockerHosts }), restricted)
  await assert.rejects(resolveAdapterEndpoint('external', 'ws://adapter.test', {
    privateDockerHosts, lookupAll: resolves('192.168.1.50', '203.0.113.1'),
  }), restricted)
  await assert.rejects(resolveAdapterEndpoint('external', 'wss://adapter.test', {
    lookupAll: resolves('192.168.1.50', '127.0.0.1'),
  }), restricted)
  await assert.rejects(resolveAdapterEndpoint('external', 'wss://adapter.test', {
    lookupAll: async () => { throw new Error('sensitive resolver message') },
  }), { reason: 'unreachable', message: 'Adapter endpoint could not be reached.' })
  const endpoint = await resolveAdapterEndpoint('external', 'ws://adapter.test/path', {
    privateDockerHosts, lookupAll: resolves('172.17.0.3', '192.168.1.40'),
  })
  assert.deepEqual(endpoint.address, { address: '172.17.0.3', family: 4 })
})

const privateAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('v1 external adapter uses its pinned socket address and never follows redirects', {
  skip: privateAddress ? false : 'a private IPv4 interface is required for the local socket fixture',
}, async t => {
  const key = 'disposable-adapter-token'
  const requests = []
  const host = 'adapter.test'
  const server = createServer()
  const adapter = new WebSocketServer({ noServer: true })
  t.after(async () => {
    for (const client of adapter.clients) client.terminate()
    await new Promise(resolve => adapter.close(resolve))
    await new Promise(resolve => server.close(resolve))
  })
  server.on('upgrade', (request, socket, head) => {
    requests.push([request.url, request.headers.host, request.headers.authorization, request.headers['sec-websocket-protocol']])
    if (request.url === '/redirect') {
      socket.end('HTTP/1.1 302 Found\r\nLocation: /do-not-follow\r\nContent-Length: 0\r\n\r\n')
      return
    }
    if (request.url === '/stall') {
      socket.on('end', () => socket.destroy())
      return
    }
    adapter.handleUpgrade(request, socket, head, connection => {
      connection.send('fixture frame')
    })
  })
  server.listen(0, privateAddress)
  await once(server, 'listening')
  const { port } = server.address()
  const endpoint = 'ws://' + host + ':' + port
  let lookups = 0
  const options = {
    privateDockerHosts,
    lookupAll: async name => {
      assert.equal(name, host)
      lookups++
      return [{ address: privateAddress, family: 4 }]
    },
  }
  const connected = await dialAdapterSocket('external', endpoint + '/fixture', key, options)
  const [frame] = await once(connected, 'message')
  assert.equal(connected.protocol, adapterV1Subprotocol)
  assert.equal(frame.toString(), 'fixture frame')
  connected.terminate()
  const redirected = await dialAdapterSocket('external', endpoint + '/redirect', key, options)
  const [error] = await once(redirected, 'error')
  assert.match(error.message, /302/)
  const stalled = await dialAdapterSocket('external', endpoint + '/stall', key, options)
  const [timeout] = await once(stalled, 'error')
  assert.match(timeout.message, /timed out|closed before/i)
  assert.ok(!timeout.message.includes(key))
  assert.deepEqual(requests, [
    ['/fixture', host + ':' + port, 'Bearer ' + key, adapterV1Subprotocol],
    ['/redirect', host + ':' + port, 'Bearer ' + key, adapterV1Subprotocol],
    ['/stall', host + ':' + port, 'Bearer ' + key, adapterV1Subprotocol],
  ])
  assert.equal(lookups, 3)
})

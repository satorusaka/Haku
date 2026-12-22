import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { dialHomeAssistantSocket, resolveHomeAssistantSocket } from '../src/v1/modules/integrations/endpoint-policy.ts'

const resolves = (...addresses) => async () => addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 }))

test('v1 endpoint policy checks schemes and every address before dialing', async () => {
  const invalid = { reason: 'invalidEndpoint' }
  const restricted = { reason: 'restrictedEndpoint' }
  const https = await resolveHomeAssistantSocket('https://ha.test/base', { lookupAll: resolves('192.168.1.12') })
  assert.equal(https.url.href, 'wss://ha.test/base/api/websocket')
  assert.equal(https.address.address, '192.168.1.12')
  const http = await resolveHomeAssistantSocket('http://10.0.0.2:8123/base/')
  assert.equal(http.url.href, 'ws://10.0.0.2:8123/base/api/websocket')
  assert.equal((await resolveHomeAssistantSocket('http://[fd00::4]:8123')).address.family, 6)
  await assert.rejects(resolveHomeAssistantSocket('http://203.0.113.1'), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://169.254.169.254'), restricted)
  await assert.rejects(resolveHomeAssistantSocket('http://2130706433'), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://[::ffff:127.0.0.1]'), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://[fe80::1]'), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://ha.test/base?secret=secret'), invalid)
  await assert.rejects(resolveHomeAssistantSocket('https://foo:bar@ha.test'), invalid)
  await assert.rejects(resolveHomeAssistantSocket('wss://ha.test/ws'), invalid)
  await assert.rejects(resolveHomeAssistantSocket('ws+unix:///local.sock'), invalid)
  // Every resolved address must be allowed, not only the first.
  await assert.rejects(resolveHomeAssistantSocket('http://ha.test', { lookupAll: resolves('192.168.1.50', '203.0.113.1') }), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://ha.test', { lookupAll: resolves('192.168.1.50', '127.0.0.1') }), restricted)
  await assert.rejects(resolveHomeAssistantSocket('https://ha.test', {
    lookupAll: async () => { throw new Error('sensitive resolver message') },
  }), { reason: 'unreachable', message: 'The address could not be reached.' })
  const endpoint = await resolveHomeAssistantSocket('http://ha.test', { lookupAll: resolves('172.17.0.3', '192.168.1.40') })
  assert.deepEqual(endpoint.address, { address: '172.17.0.3', family: 4 })
})

const privateAddress = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('a Home Assistant connection uses its pinned socket address and never follows redirects', {
  skip: privateAddress ? false : 'a private IPv4 interface is required for the local socket fixture',
}, async t => {
  const requests = []
  const host = 'ha.test'
  const server = createServer()
  const peer = new WebSocketServer({ noServer: true })
  t.after(async () => {
    for (const client of peer.clients) client.terminate()
    await new Promise(resolve => peer.close(resolve))
    await new Promise(resolve => server.close(resolve))
  })
  server.on('upgrade', (request, socket, head) => {
    requests.push([request.url, request.headers.host, request.headers.authorization])
    if (request.url === '/redirect/api/websocket') {
      socket.end('HTTP/1.1 302 Found\r\nLocation: /do-not-follow\r\nContent-Length: 0\r\n\r\n')
      return
    }
    if (request.url === '/stall/api/websocket') {
      socket.on('end', () => socket.destroy())
      return
    }
    peer.handleUpgrade(request, socket, head, connection => {
      connection.send('fixture frame')
    })
  })
  server.listen(0, privateAddress)
  await once(server, 'listening')
  const { port } = server.address()
  const endpoint = 'http://' + host + ':' + port
  let lookups = 0
  const options = {
    lookupAll: async name => {
      assert.equal(name, host)
      lookups++
      return [{ address: privateAddress, family: 4 }]
    },
  }
  const connected = await dialHomeAssistantSocket(endpoint + '/fixture', options)
  const [frame] = await once(connected, 'message')
  assert.equal(frame.toString(), 'fixture frame')
  connected.terminate()
  const redirected = await dialHomeAssistantSocket(endpoint + '/redirect', options)
  const [error] = await once(redirected, 'error')
  assert.match(error.message, /302/)
  const stalled = await dialHomeAssistantSocket(endpoint + '/stall', options)
  const [timeout] = await once(stalled, 'error')
  assert.match(timeout.message, /timed out|closed before/i)
  assert.deepEqual(requests, [
    ['/fixture/api/websocket', host + ':' + port, undefined],
    ['/redirect/api/websocket', host + ':' + port, undefined],
    ['/stall/api/websocket', host + ':' + port, undefined],
  ])
  assert.equal(lookups, 3)
})

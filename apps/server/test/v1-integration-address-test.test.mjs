// The Test button beside a Home Assistant or adapter address (HAK-233 follow-up): no token, nothing saved.
import assert from 'node:assert/strict'
import { networkInterfaces } from 'node:os'
import test from 'node:test'
import { testEndpoint } from '../src/v1/modules/integrations/endpoint-test.ts'
import { fakeHomeAssistant } from '../test-support/fake-ha-v1.mjs'

const address = Object.values(networkInterfaces()).flat().find(item =>
  item?.family === 'IPv4' && /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(item.address))?.address

test('a Home Assistant address answers with its version before any token', { skip: !address, timeout: 10000 }, async t => {
  const fixture = await fakeHomeAssistant(t, address)
  const host = new URL(fixture.origin).host
  assert.deepEqual(await testEndpoint('home-assistant', fixture.origin), { result: 'reachable', address: host, detail: 'Home Assistant 2026.10.0' })
  assert.equal(fixture.httpRequests.length, 0, 'only the WebSocket is opened')
})

test('addresses outside the connection policy are refused before Haku dials them', async () => {
  assert.match((await testEndpoint('home-assistant', 'http://localhost:8123')).message, /private network/)
  assert.match((await testEndpoint('home-assistant', 'ftp://ha.example')).message, /http or https/)
  assert.match((await testEndpoint('external', 'ws://192.168.1.20:8080')).message, /wss/)
  assert.equal((await testEndpoint('home-assistant', 'https://ha.invalid', { lookupAll: async () => [] })).result, 'unreachable')
})

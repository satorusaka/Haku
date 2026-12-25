import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { resolveHttpDestination } from '../src/v1/modules/integrations/endpoint-policy.ts'

const resolves = (...addresses) => ({ lookupAll: async () => addresses.map(address => ({ address, family: address.includes(':') ? 6 : 4 })) })
const restricted = { reason: 'restrictedEndpoint' }
const onNetwork = address => resolveHttpDestination(new URL(address), true)
const online = (address, options) => resolveHttpDestination(new URL(address), false, options)

test('an address on the home network is a private IP address, over HTTP or HTTPS', async () => {
  for (const address of ['http://10.0.0.2:8123', 'https://192.168.1.12', 'http://172.16.0.1', 'http://[fd00::4]:8123']) await onNetwork(address)
  for (const address of ['http://203.0.113.1', 'https://169.254.169.254', 'http://2130706433', 'https://[::ffff:127.0.0.1]', 'https://[fe80::1]',
    'https://[::1]', 'http://home.test', 'ftp://10.0.0.2']) await assert.rejects(onNetwork(address), restricted, address)
})

test('a public address is HTTPS, and every address its name has must be public', async () => {
  await online('https://api.test', resolves('93.184.215.14', '2606:4700::1111'))
  await assert.rejects(online('http://api.test', resolves('93.184.215.14')), restricted)
  for (const other of ['192.168.1.50', '127.0.0.1', '169.254.169.254', '100.64.0.1', '203.0.113.1', 'fd00::4', '::1', '2002::1']) {
    await assert.rejects(online('https://api.test', resolves('93.184.215.14', other)), restricted, other)
  }
})

test('a name that can’t be looked up is unreachable, without the resolver’s own message', async () => {
  await assert.rejects(online('https://api.test', { lookupAll: async () => { throw new Error('sensitive resolver message') } }),
    { reason: 'unreachable', message: 'The address could not be reached.' })
  await assert.rejects(online('https://api.test', resolves()), { reason: 'unreachable' })
})

test('the connection goes to the address that was checked, and to no other host', async () => {
  const lookup = promisify(await online('https://api.test', resolves('93.184.215.14', '93.184.215.15')))
  assert.deepEqual(await lookup('api.test', { all: true }), [{ address: '93.184.215.14', family: 4 }])
  await assert.rejects(lookup('other.test', { all: true }), restricted)
})

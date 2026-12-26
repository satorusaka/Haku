// API key sign-in for extensions (HAK-540).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apiKeyPage, v1ExtensionManifestSchema } from '../src/index.ts'

const manifest = (apiKey, change = {}) => ({
  formatVersion: 1, id: 'example.photos', title: 'Photos', repository: 'example/photos', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  connection: { settings: [
    { key: 'address', label: 'Server address', type: 'address' },
    { key: 'key', label: 'API key', secret: true },
    { key: 'spare', label: 'Spare key', secret: true, required: false },
  ], apiKey },
  runtime: { module: { path: 'runtime/module.js', sha256: 'a'.repeat(64) }, local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Photos' }],
    sendTo: { key: ['local:address'], spare: ['local:address'] }, ...change },
})
const issues = input => {
  const result = v1ExtensionManifestSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('/'))
}

test('an extension names the setting that holds its API key, and where to create one', () => {
  assert.deepEqual(issues(manifest({ setting: 'key' })), [])
  assert.deepEqual(issues(manifest({ setting: 'key', create: { url: 'https://example.com/account/keys' } })), [])
  assert.deepEqual(issues(manifest({ setting: 'key', create: { setting: 'address', path: '/user-settings?isOpen=api-keys' } })), [])
})

test('the key is a secret the module can send somewhere', () => {
  assert.deepEqual(issues(manifest({ setting: 'spare' })), [], 'an optional one')
  for (const setting of ['missing', 'address']) assert.deepEqual(issues(manifest({ setting })), ['connection/apiKey/setting'], setting)
  assert.deepEqual(issues(manifest({ setting: 'key' }, { sendTo: {} })), ['connection/apiKey/setting'])
  const { runtime: _, ...withoutCode } = manifest({ setting: 'key' })
  assert.deepEqual(issues(withoutCode), ['connection/apiKey'])
})

test('the page to create a key is a public https page, or a path at an address the module reaches', () => {
  for (const url of ['http://example.com/keys', 'javascript:alert(1)', 'https://user:pass@example.com/']) {
    assert.match(issues(manifest({ setting: 'key', create: { url } })).join(), /^connection\/apiKey\/create/, url)
  }
  assert.deepEqual(issues(manifest({ setting: 'key', create: { setting: 'key', path: '/keys' } })), ['connection/apiKey/create/setting'])
  for (const path of ['keys', '//elsewhere.example/keys', '/\\elsewhere.example']) {
    assert.match(issues(manifest({ setting: 'key', create: { setting: 'address', path } })).join(), /^connection\/apiKey\/create/, path)
  }
  // Nothing to open in a browser at an MQTT broker.
  const broker = manifest({ setting: 'key', create: { setting: 'address', path: '/keys' } }, { local: [{ setting: 'address', protocols: ['mqtt'], topics: ['a'], purpose: 'Broker' }] })
  assert.deepEqual(issues(broker), ['connection/apiKey/create/setting'])
})

test('the page follows the address as the Owner types it', () => {
  const create = { setting: 'address', path: '/user-settings?isOpen=api-keys', scheme: 'http' }
  const page = address => apiKeyPage(create, { address })
  assert.equal(page('https://photos.example.com'), 'https://photos.example.com/user-settings?isOpen=api-keys')
  assert.equal(page('192.168.1.20:2283'), 'http://192.168.1.20:2283/user-settings?isOpen=api-keys')
  assert.equal(page(' http://nas.local:2283/photos '), 'http://nas.local:2283/user-settings?isOpen=api-keys')
  for (const address of [undefined, '', 'not an address', 'http://user:pass@nas.local', 'javascript:alert(1)']) assert.equal(page(address), undefined, String(address))
  assert.equal(apiKeyPage({ url: 'https://example.com/keys' }, {}), 'https://example.com/keys')
  assert.equal(apiKeyPage(null, { address: 'nas.local' }), undefined)
})

// The extension manifest's runtime block (ADR-041, HAK-204).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runtimeWidening, v1ExtensionManifestSchema, v1ExtensionRuntimeSchema } from '../src/index.ts'

const digest = 'a'.repeat(64)
const base = {
  formatVersion: 1, id: 'example.nas', title: 'NAS', repository: 'example/nas', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
  adapter: { household: true, settings: [{ key: 'address', label: 'Address' }, { key: 'apiKey', label: 'API key', secret: true }] },
}
const manifest = runtime => ({ ...base, runtime: { module: { path: 'runtime/module.js', sha256: digest }, location: { precision: 'coarse', purpose: 'Weather' }, ...runtime } })
const issues = input => {
  const result = v1ExtensionManifestSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map(issue => issue.path.join('/') + ': ' + issue.message)
}

test('a runtime block declares hosts, devices and where each secret may go', () => {
  assert.deepEqual(issues(manifest({
    network: [{ host: 'api.example.com', purpose: 'Weather' }],
    local: [{ setting: 'address', protocols: ['https', 'wss'], purpose: 'Your NAS' }],
    sendTo: { apiKey: ['local:address'] },
  })), [])
  const parsed = v1ExtensionManifestSchema.parse(manifest({}))
  assert.equal(parsed.runtime.refreshSeconds, 30)
  assert.equal(parsed.runtime.storageBytes, 1024 * 1024)
})

test('the runtime block is checked against the adapter settings', () => {
  const cases = {
    'runtime/local/0/setting': manifest({ local: [{ setting: 'missing', protocols: ['http'], purpose: 'x' }] }),
    'runtime/local/0/setting ': manifest({ local: [{ setting: 'apiKey', protocols: ['http'], purpose: 'x' }] }),
    'runtime/sendTo/address': manifest({ sendTo: { address: ['api.example.com'] }, network: [{ host: 'api.example.com', purpose: 'x' }] }),
    'runtime/sendTo/apiKey': manifest({ sendTo: { apiKey: ['evil.example.com'] } }),
    'runtime/location': { ...manifest({}), adapter: { ...base.adapter, household: false } },
    'runtime/location ': { ...manifest({}), runtime: { module: { path: 'runtime/module.js', sha256: digest } } },
    'runtime/local/0/topics': manifest({ local: [{ setting: 'address', protocols: ['mqtt'], purpose: 'x' }] }),
    'runtime/local/0/topics/0': manifest({ local: [{ setting: 'address', protocols: ['mqtt'], topics: ['a/#/b'], purpose: 'x' }] }),
    'runtime/module/path': manifest({ module: { path: 'runtime/module.wasm', sha256: digest } }),
  }
  for (const [path, input] of Object.entries(cases)) {
    const found = issues(input)
    assert.ok(found.some(issue => issue.startsWith(path.trim() + ':')), `${path.trim()} is reported: ${JSON.stringify(found)}`)
  }
})

test('an update asks again only for what it adds (HAK-213)', () => {
  const base = v1ExtensionRuntimeSchema.parse({
    module: { path: 'runtime/module.js', sha256: 'a'.repeat(64) },
    network: [{ host: 'api.example.com', purpose: 'Data' }],
    local: [{ setting: 'address', protocols: ['https'], ports: [443], purpose: 'NAS' }],
    location: { precision: 'coarse', purpose: 'Weather' }, sendTo: { apiKey: ['api.example.com'] },
  })
  const labels = { address: 'NAS address', apiKey: 'API key' }
  assert.deepEqual(runtimeWidening(undefined, base).map(item => item.kind), ['code'], 'a first module asks once for everything')
  assert.deepEqual(runtimeWidening(base, base), [])
  assert.deepEqual(runtimeWidening(base, undefined), [], 'dropping the module narrows')
  const narrower = { ...base, network: [], local: [], location: undefined, sendTo: {}, storageBytes: 0 }
  assert.deepEqual(runtimeWidening(base, narrower), [], 'narrowing applies silently')
  assert.deepEqual(runtimeWidening(base, { ...base, module: { ...base.module, sha256: 'b'.repeat(64) } }), [], 'new code alone asks nothing')
  const wider = {
    ...base, network: [...base.network, { host: 'cdn.example.com', purpose: 'Images' }],
    local: [{ ...base.local[0], protocols: ['https', 'wss'], ports: [443, 8443] }],
    location: { precision: 'precise', purpose: 'Stops' }, sendTo: { apiKey: ['api.example.com', 'local:address'] },
    actions: true, storageBytes: base.storageBytes * 2,
  }
  assert.deepEqual(runtimeWidening(base, wider, labels).map(item => item.text), [
    'Connects to cdn.example.com',
    'Uses wss with your NAS address device',
    'Uses port 8443 on your NAS address device',
    'Uses your exact location',
    'Sends your API key to your NAS address device',
    'Responds when someone uses its widgets’ controls, such as play or a switch',
    'Stores up to 2048 KB',
  ])
})

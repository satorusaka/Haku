// The extension manifest's runtime block (ADR-041, HAK-204).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v1ExtensionManifestSchema } from '../src/index.ts'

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

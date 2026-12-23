import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ExtensionReleaseError, releaseCompatibility, sha256, validateExtensionRelease } from '@haku/extension-host/release'
import { checkWidgetCapabilities } from '../src/v1/modules/extensions/capabilities.ts'

// Extensions may ship widget format 1 (ADR-042): the release check runs the shared parser over the standard
// capabilities and the release's own.
const repository = 'example/bus'
const capability = {
  name: 'example.bus.arrivals.v1',
  report: { type: 'object', required: ['stop'], properties: { stop: { type: 'string', maxLength: 64 } } },
  actions: {},
}
const releaseWidget = (overrides = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'example.bus.board', release: '1.0.0', title: 'Board',
  inputs: { arrivals: { capability: capability.name } }, settings: {},
  layouts: [{ footprint: '2x1', root: { type: 'text', text: { ref: 'arrivals.stop' } } }],
  ...overrides,
})

function release(widgets, capabilities = [capability]) {
  const files = new Map()
  const manifest = { formatVersion: 1, id: 'example.bus', title: 'Bus', repository, version: '2.0.0', compatibility: { serverMajor: 1 }, widgets: [], capabilities: [] }
  for (const [kind, items] of [['widgets', widgets], ['capabilities', capabilities]]) {
    for (const [index, item] of items.entries()) {
      const path = `release/${kind}-${index}.json`
      const bytes = Buffer.from(JSON.stringify(item))
      files.set(path, bytes)
      manifest[kind].push({ path, sha256: sha256(bytes) })
    }
  }
  return validateExtensionRelease(Buffer.from(JSON.stringify(manifest)), repository, '2.0.0', async path => files.get(path))
}

const rejected = async (promise, code) => {
  const error = await promise.then(() => assert.fail('expected a rejection'), error => error)
  assert.ok(error instanceof ExtensionReleaseError)
  assert.equal(error.code, code)
  return error
}

test('a release can ship widgets that read its own capabilities', async () => {
  const { widgets, capabilities } = await release([releaseWidget()])
  assert.equal(widgets[0].formatVersion, 1)
  assert.equal(widgets[0].key, 'example.bus.board')
  assert.deepEqual(capabilities.map(item => item.name), [capability.name])
  // Install checks it again against the installed registry.
  assert.doesNotThrow(() => checkWidgetCapabilities(widgets, { [capability.name]: { report: capability.report, actions: {} } }))
  assert.throws(() => checkWidgetCapabilities(widgets, {}), error => error.code === 'INVALID_EXTENSION_ARTIFACT'
    && error.details.issues[0].path === '/widgets/example.bus.board/inputs/arrivals/capability' && error.details.issues[0].code === 'UNKNOWN_CAPABILITY')
})

test('a widget gets the diagnostics, with paths inside its release file', async () => {
  const error = await rejected(release([releaseWidget({ layouts: [{ footprint: '2x1', root: { type: 'text', text: { ref: 'arrivals.missing' } } }] })]),
    'INVALID_EXTENSION_ARTIFACT')
  assert.deepEqual(error.issues.map(issue => [issue.path, issue.code]), [['/release/widgets-0.json/layouts/0/root/text', 'FIELD_MISSING']])
})

test('a manifest with settings this server doesn’t know needs a newer Haku (HAK-603)', async () => {
  const manifest = { formatVersion: 1, id: 'example.bus', title: 'Bus', repository, version: '2.0.0', compatibility: { serverMajor: 1 }, sparkle: true, widgets: [],
    capabilities: [{ path: 'release/a.json', sha256: 'a'.repeat(64) }] }
  const compatibility = value => releaseCompatibility(Buffer.from(JSON.stringify(value)), repository, '2.0.0', '0.2.0')
  assert.deepEqual(compatibility(manifest), { compatibility: 'incompatible', needsHaku: null })
  assert.deepEqual(compatibility({ ...manifest, title: 7 }), { compatibility: 'invalid', needsHaku: null }, 'Something else is wrong too.')
  const error = await rejected(validateExtensionRelease(Buffer.from(JSON.stringify(manifest)), repository, '2.0.0', async () => assert.fail('nothing is read')), 'INCOMPATIBLE_EXTENSION')
  assert.match(error.issues[0].message, /sparkle/)
})

test('widgets keep the extension key rules and may not be complications', async () => {
  await rejected(release([releaseWidget({ key: 'other.board' })]), 'INVALID_EXTENSION_ARTIFACT')
  await rejected(release([releaseWidget(), releaseWidget()]), 'INVALID_EXTENSION_ARTIFACT')
})

test('only Haku’s own repository can ship an extension named haku.', async () => {
  const module = Buffer.from('globalThis.__module = {}')
  const bundled = from => validateExtensionRelease(Buffer.from(JSON.stringify({
    formatVersion: 1, id: 'haku.weather', title: 'Weather', repository: from, version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'release/runtime.js', sha256: sha256(module) } },
  })), from, '1.0.0', async () => module)
  assert.equal((await bundled('satorusaka/haku')).manifest.id, 'haku.weather')
  await rejected(bundled('example/bus'), 'INVALID_EXTENSION_MANIFEST')
})

test('an icon must be a 512 px PNG that matches its digest, and is not an extension alone', async () => {
  const png = (width, height) => {
    const bytes = Buffer.alloc(33)
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    bytes.write('IHDR', 12, 'latin1')
    bytes.writeUInt32BE(width, 16)
    bytes.writeUInt32BE(height, 20)
    return bytes
  }
  const definition = Buffer.from(JSON.stringify(capability))
  const withIcon = (icon, digest = sha256(icon), capabilities = [{ path: 'release/count.json', sha256: sha256(definition) }], path = 'release/icon.png') =>
    validateExtensionRelease(Buffer.from(JSON.stringify({
      formatVersion: 1, id: 'example.bus', title: 'Bus', repository, version: '2.0.0', compatibility: { serverMajor: 1 }, widgets: [], capabilities,
      iconFile: { path, sha256: digest },
    })), repository, '2.0.0', async file => file === path ? icon : definition)
  assert.deepEqual((await withIcon(png(512, 512))).iconFile, png(512, 512))
  await rejected(withIcon(png(512, 256)), 'INVALID_EXTENSION_ARTIFACT')
  await rejected(withIcon(Buffer.from('<svg/>')), 'INVALID_EXTENSION_ARTIFACT')
  await rejected(withIcon(Buffer.concat([png(512, 512), Buffer.alloc(256 * 1024)])), 'INVALID_EXTENSION_ARTIFACT')
  await rejected(withIcon(png(512, 512), '0'.repeat(64)), 'EXTENSION_ARTIFACT_MISMATCH')
  await rejected(withIcon(png(512, 512), undefined, []), 'INVALID_EXTENSION_MANIFEST')
  await rejected(withIcon(png(512, 512), undefined, undefined, 'release/icon.svg'), 'INVALID_EXTENSION_MANIFEST')
})

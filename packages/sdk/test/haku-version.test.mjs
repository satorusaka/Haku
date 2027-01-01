// The oldest Haku an extension names (HAK-604), on the server's side and haku build's.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { z } from 'zod'
import { v1ExtensionManifestSchema, v2CapabilityDefinitionSchema } from '@haku/contracts'
import { manifestSchema } from '../../contracts/src/widgets/wire.ts'
import { hakuFeatures, hakuIsAtLeast, hakuVersionProblems, oldestHaku } from '@haku/extension-host/haku-version'
import { readManifest, releaseCompatibility } from '@haku/extension-host/release'

const base = {
  formatVersion: 1, id: 'example.bus', title: 'Bus', repository: 'example/bus', version: '1.0.0', compatibility: { serverMajor: 1, haku: '0.3.0' },
  widgets: [{ path: 'release/bus.widget.json', sha256: 'a'.repeat(64) }],
}
const bytes = manifest => Buffer.from(JSON.stringify(manifest))
const on = (haku, manifest = base) => releaseCompatibility(bytes(manifest), 'example/bus', '1.0.0', haku)
const refused = (code, needsHaku) => error => error.code === code && error.needsHaku === needsHaku

test('a server is new enough from the named release on, candidates and builds without a number included', () => {
  for (const server of ['0.3.0', '0.3.1', '0.10.0', '1.0.0', '0.3.0-rc.1', 'dev', 'edge-5d897b8']) assert.ok(hakuIsAtLeast(server, '0.3.0'), server)
  for (const server of ['0.2.9', '0.2.0-rc.2', '0.1.0']) assert.ok(!hakuIsAtLeast(server, '0.3.0'), server)
})

test('an older Haku refuses the release and says what it needs, whatever else the manifest holds', () => {
  assert.deepEqual(on('0.3.0'), { compatibility: 'compatible', needsHaku: null })
  assert.deepEqual(on('0.2.0'), { compatibility: 'incompatible', needsHaku: '0.3.0' })
  assert.deepEqual(on('0.2.0', { ...base, formatVersion: 2, widgets: 'new' }), { compatibility: 'incompatible', needsHaku: '0.3.0' })
  assert.throws(() => readManifest(bytes(base), 'example/bus', '1.0.0', '0.2.0'), refused('INCOMPATIBLE_EXTENSION', '0.3.0'))
})

test('a Haku that is new enough ignores settings it does not know, at any depth', () => {
  const runtime = { module: { path: 'release/runtime.js', sha256: 'b'.repeat(64) }, refreshSeconds: 60, network: [{ host: 'api.example.com', purpose: 'Times', later: true }] }
  const read = readManifest(bytes({ ...base, banner: 'x.png', runtime: { ...runtime, files: ['/etc'] } }), 'example/bus', '1.0.0', '0.3.0')
  assert.deepEqual(read, readManifest(bytes({ ...base, runtime: { ...runtime, network: [{ host: 'api.example.com', purpose: 'Times' }] } }), 'example/bus', '1.0.0', '0.3.0'))
  // A known setting with a wrong value is still wrong.
  assert.equal(on('0.3.0', { ...base, banner: 'x.png', title: 3 }).compatibility, 'invalid')
  // A setting Haku retired is not a newer one.
  assert.equal(on('0.3.0', { ...base, connector: {} }).compatibility, 'invalid')
})

test('without the line, or in haku-sdk, every setting must be known', () => {
  const unnamed = { ...base, compatibility: { serverMajor: 1 } }
  assert.equal(on('0.3.0', unnamed).compatibility, 'compatible')
  assert.deepEqual(on('0.3.0', { ...unnamed, banner: 'x.png' }), { compatibility: 'incompatible', needsHaku: null })
  assert.throws(() => readManifest(bytes({ ...base, banner: 'x.png' }), 'example/bus', '1.0.0'), refused('INCOMPATIBLE_EXTENSION', undefined))
})

test('the build names what needs a newer Haku than the line says', () => {
  const features = [
    { since: '0.3.0', name: 'A second tap on a button', used: () => true },
    { since: '0.4.0', name: 'A map', used: () => true }, { since: '0.4.0', name: 'A camera', used: () => false },
  ]
  const release = haku => ({ manifest: { ...base, compatibility: { serverMajor: 1, haku } }, widgets: [], capabilities: [] })
  assert.deepEqual(hakuVersionProblems(release('0.3.0'), features), ["haku: A map needs Haku 0.4.0. Set haku to '0.4.0', or remove it."])
  assert.deepEqual(hakuVersionProblems(release('0.4.0'), features), [])
  assert.deepEqual(hakuVersionProblems(release('0.1.0'), features), [`haku: ${oldestHaku} is the oldest Haku this haku-sdk builds for. Set haku to '${oldestHaku}' or newer.`])
  for (const { since } of hakuFeatures) assert.ok(!hakuIsAtLeast(oldestHaku, since), `${since} is after ${oldestHaku}`)
})

test('what came after the oldest Haku is found in a release that uses it', () => {
  const widget = settings => ({ inputs: { list: { capability: 'example.list.v1', ...settings } } })
  const problems = (manifest, widgets = []) => hakuVersionProblems({ manifest: { ...base, compatibility: { serverMajor: 1, haku: oldestHaku }, ...manifest }, widgets, capabilities: [] })
  assert.deepEqual(problems({ connection: { settings: [{ key: 'token', maxLength: 512 }] }, capabilities: Array(8).fill({}) }, [widget({})]), [])
  assert.match(problems({}, [widget({ settings: ['sort'] })]).join(), /passes its settings to the module needs Haku 0\.3\.0/)
  const drawn = root => problems({}, [{ ...widget({}), layouts: [{ footprint: '4x4', root }] }])
  assert.deepEqual(drawn({ type: 'text', typography: { trim: 'cap' } }), [])
  assert.match(drawn({ type: 'text', modifiers: [{ op: 'over', content: { type: 'scene', marks: [{ type: 'line', trim: [0, 1] }] } }] }).join(), /drawing over a node.*needs Haku 0\.3\.0[^]*stroke drawn in part/)
  assert.deepEqual(drawn({ type: 'text', modifiers: [{ op: 'frame', width: 'fill' }] }), [])
  assert.match(drawn({ type: 'image', modifiers: [{ op: 'frame', maxWidth: '50%' }] }).join(), /maxWidth needs Haku 0\.3\.0/)
  assert.match(drawn({ type: 'fitList', linger: 2, row: { type: 'toggle', args: { item: 'a' } } }).join(), /switch with arguments[^]*linger or wrap/)
  assert.match(drawn({ type: 'text', when: [{ field: { ref: 'a.due' }, days: 1 }] }).join(), /condition on the next few days needs Haku 0\.3\.0/)
  assert.match(drawn({ type: 'text', text: { ref: '$clock.today' } }).join(), /clock\.today needs Haku 0\.3\.0/)
  assert.match(drawn({ type: 'scene', marks: [{ type: 'dots', pattern: 'a.a' }] }).join(), /grid of dots needs Haku 0\.4\.0/)
  assert.match(problems({}, [widget({ capability: 'tasks.list.v1' })]).join(), /to-do list.*needs Haku 0\.3\.0/)
  assert.match(drawn({ type: 'chart', marks: [{ type: 'now', paint: 'primary' }, { type: 'line', nowDot: true, past: 'faint' }] }).join(), /chart that marks now needs Haku 0\.4\.0/)
  assert.match(drawn({ type: 'chart', scales: { y: { kind: 'linear', room: { top: 20 } } }, marks: [{ type: 'label', stat: 'max', unit: '°' }] }).join(), /scale with room[^]*unit or digits/)
  assert.deepEqual(drawn({ type: 'value', value: { ref: 'a.items.9.time' } }), [])
  assert.match(drawn({ type: 'value', value: { ref: 'a.items.12.time' } }).join(), /past the tenth of a list/)
  assert.match(problems({ capabilities: Array(9).fill({}) }).join(), /More than 8 widgets or capabilities needs Haku 0\.3\.0/)
  assert.match(problems({ connection: { settings: [{ key: 'token', maxLength: 4096 }] } }).join(), /longer than 512 characters needs Haku 0\.3\.0/)
  const settings = setting => problems({ connection: { settings: [{ key: 'day', type: 'choices', maxLength: 512, ...setting }] } })
  for (const type of ['date', 'time', 'dateRange', 'timeRange', 'duration', 'color', 'list']) assert.match(settings({ type }).join(), /date, time, duration, colour or list needs Haku 0\.4\.0/)
  assert.match(settings({ type: 'choice', multiple: true }).join(), /several picks or a search needs Haku 0\.4\.0/)
  assert.match(settings({ type: 'choice', search: true }).join(), /several picks or a search needs Haku 0\.4\.0/)
  for (const form of [{ fields: [{ key: 'date' }] }, { forms: [{ key: 'route' }] }]) assert.match(settings(form).join(), /form to add to a list needs Haku 0\.4\.0/)
  assert.deepEqual(settings({}), [])
})

/** Every distinct object and list of values an extension's files can hold. */
function shapes(schema, found = new Set()) {
  if (Array.isArray(schema)) for (const item of schema) shapes(item, found)
  else if (schema && typeof schema === 'object') {
    if (schema.properties) found.add(`{ ${Object.keys(schema.properties).sort().join(', ')} }`)
    if (Array.isArray(schema.enum)) found.add(schema.enum.map(value => JSON.stringify(value)).sort().join(' | '))
    if ('const' in schema) found.add(JSON.stringify(schema.const))
    for (const value of Object.values(schema)) shapes(value, found)
  }
  return found
}

// Fails when an extension can use something new, so its author can be told which Haku it needs.
test('every addition to the extension format has been considered for hakuFeatures', () => {
  const file = new URL('extension-format.txt', import.meta.url)
  const now = [['Manifest', v1ExtensionManifestSchema], ['Widget', manifestSchema], ['Capability', v2CapabilityDefinitionSchema]]
    .map(([name, schema]) => `# ${name}\n${[...shapes(z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' }))].sort().join('\n')}\n`).join('\n')
  if (process.env.HAKU_UPDATE_FORMAT) writeFileSync(file, now)
  assert.equal(now, readFileSync(file, 'utf8'), `The extension format changed. If an older Haku can't run an extension that uses the change, add it to hakuFeatures in packages/extension-host/src/haku-version.ts. Then run this test once with HAKU_UPDATE_FORMAT=1.`)
})

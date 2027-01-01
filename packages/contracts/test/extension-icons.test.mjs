// Icons that extensions add (doc 34, HAK-334).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extensionIconParts, extensionIconSetSchema, iconNameSchema, iconNamesIn, isExtensionIconName, isIconName, isMaterialIconName, pathCommandCount, pathDataIssue, v1IconDrawingsSchema, v1ExtensionManifestSchema } from '../src/index.ts'

const bus = 'M6 2h12a3 3 0 0 1 3 3v13a2 2 0 0 1-2 2v1.5a1.5 1.5 0 0 1-3 0V20H8v1.5a1.5 1.5 0 0 1-3 0V20a2 2 0 0 1-2-2V5a3 3 0 0 1 3-3Zm0 4v5h12V6Z'

test('extension icons are named <extension id>:<icon>, apart from Material names', () => {
  assert.ok(isMaterialIconName('mode_fan'))
  assert.ok(isExtensionIconName('satorusaka.sgbus:bus_double_deck'))
  assert.ok(isIconName('satorusaka.sgbus:bus_double_deck'))
  assert.deepEqual(extensionIconParts('acme.home-lab:pi_hole'), { extension: 'acme.home-lab', icon: 'pi_hole' })
  assert.equal(extensionIconParts('mode_fan'), undefined)
  // A prefix needs a dot, so haku: and mdi: can never be an extension's.
  for (const name of ['haku:clock', 'mdi:ray-vertex', 'acme-pack:robot', 'acme.pack:Robot', 'acme.pack:', 'acme.pack:a-b', 'Acme.pack:robot', 'mode_fanx']) {
    assert.equal(isIconName(name), false, name)
  }
  assert.equal(isExtensionIconName(`${'a'.repeat(78)}.b:${'c'.repeat(48)}`), true)
  assert.equal(isExtensionIconName(`${'a'.repeat(78)}.b:${'c'.repeat(49)}`), false)
  assert.ok(iconNameSchema.safeParse('acme.pack:robot').success)
})

test('icon names are found by value anywhere in a widget or report', () => {
  const found = iconNamesIn({ layouts: [{ root: { type: 'icon', name: 'acme.pack:robot' } }], settings: { icon: { default: 'lightbulb' } }, label: 'not an icon' })
  assert.deepEqual([...found].sort(), ['acme.pack:robot', 'lightbulb'])
})

test('path data is only commands and numbers inside the grid', () => {
  assert.equal(pathDataIssue(bus), undefined)
  assert.equal(pathDataIssue('M2 2L22 22z'), undefined)
  assert.equal(pathDataIssue('m2 2 20 0 0 20z'), undefined)
  assert.equal(pathDataIssue('M1e1 1.5E0l.5.5'), undefined)
  assert.match(pathDataIssue('L2 2'), /starts with a move/)
  assert.match(pathDataIssue('M2 2<script>'), /Unexpected/)
  assert.match(pathDataIssue('M2 2 url(#x)'), /Unexpected/)
  assert.match(pathDataIssue('M2 2L2'), /needs 2 numbers/)
  assert.match(pathDataIssue('M0 0L100 0'), /outside/)
  assert.match(pathDataIssue('M40 0l20 0'), /outside/) // relative points are followed
  assert.match(pathDataIssue('M2 2A99 1 0 0 1 4 4'), /radius/)
  assert.match(pathDataIssue('M2 2A1 1 0 2 1 4 4'), /flag/)
  assert.equal(pathCommandCount('M2 2 4 4 6 6Z'), 4)
})

test('an icons.json lists labelled drawings within the limits', () => {
  const ok = extensionIconSetSchema.safeParse({ formatVersion: 1, icons: { bus_double_deck: { label: 'Double-decker bus', keywords: ['sbs'], regular: [bus] } } })
  assert.ok(ok.success)
  const bad = (icons) => extensionIconSetSchema.safeParse({ formatVersion: 1, icons }).error.issues.map(issue => issue.path.join('/'))
  assert.deepEqual(bad({ 'Bus': { label: 'Bus', regular: [bus] } }), ['icons/Bus'])
  assert.deepEqual(bad({ bus: { label: 'Bus', regular: ['M0 0L999 0'] } }), ['icons/bus/regular/0'])
  assert.deepEqual(bad({ bus: { label: 'Bus', regular: [bus], color: '#f00' } }), ['icons/bus'])
  assert.deepEqual(bad({ bus: { label: 'Bus', regular: [('M2 2' + 'L3 3'.repeat(1600)).slice(0, 8000)] } }), ['icons/bus/regular'])
  assert.deepEqual(bad({}), ['icons'])
})

test('a manifest lists its icons.json, and displays accept extension drawings', () => {
  const manifest = { formatVersion: 1, id: 'acme.pack', title: 'Pack', repository: 'acme/pack', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    icons: { path: 'release/icons.json', sha256: 'a'.repeat(64) }, icon: 'acme.pack:robot' }
  assert.ok(v1ExtensionManifestSchema.safeParse(manifest).success)
  assert.ok(v1IconDrawingsSchema.safeParse({ 'acme.pack:robot': { regular: [bus], fill: [bus] } }).success)
})

// List and optionIcons settings (HAK-352): the Owner's options, their order and an icon per option, as v2's.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { climateOptionIcons } from '../src/climate-option-icons.ts'
import { checkPreview, conditionMatches, standardRegistry, validateManifest, validateSettings } from '../src/widgets/index.ts'
import segmented from '../../../examples/widgets/segmented-control.ts'
import climate from '../../../examples/widgets/climate.ts'

const codes = diagnostics => diagnostics.map(item => item.code)

test('Segmented Control declares v2\'s Options and Icons over its input\'s modes', () => {
  assert.deepEqual(segmented.settings.options, { kind: 'list', label: 'Options', default: null, max: 16, options: { ref: 'control.modes' } })
  assert.deepEqual(segmented.settings.icons, { kind: 'optionIcons', label: 'Icons', default: {}, options: { ref: 'control.modes' } })
  assert.deepEqual(validateManifest(segmented), [])
  // Null follows the device; a list holds distinct options, up to max; icons are Material Symbols per option.
  assert.deepEqual(validateSettings(segmented, { options: null, icons: {} }), [])
  assert.deepEqual(validateSettings(segmented, { options: ['turbo', 'low'], icons: { low: 'bedtime' } }), [])
  assert.deepEqual(codes(validateSettings(segmented, { options: ['low', 'low'] })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(segmented, { options: Array.from({ length: 17 }, (_, i) => 'm' + i) })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(segmented, { options: 'low' })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(segmented, { icons: { low: 'not-an-icon' } })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(segmented, { icons: ['bedtime'] })), ['INVALID_SETTING'])
})

test('Climate declares v2\'s Modes list and icon settings, with v2\'s defaults', () => {
  const modes = climate.settings.modes
  assert.equal(modes.kind, 'list')
  assert.deepEqual(modes.default, ['auto', 'heat', 'fan_only', 'cool'])
  assert.equal(modes.max, 4)
  assert.deepEqual(modes.offeredBy, { ref: 'zone.modes' })
  // Each fixed mode carries the glyph Home Assistant's integration gives it.
  for (const option of modes.options) assert.equal(option.icon, climateOptionIcons.hvacMode[option.value])
  for (const key of ['modeIcons', 'fanIcons', 'swingIcons', 'swingHorizontalIcons']) assert.equal(climate.settings[key].kind, 'optionIcons')
  assert.deepEqual(validateManifest(climate), [])
  // Fixed options: only those, never null.
  assert.deepEqual(validateSettings(climate, { modes: ['cool', 'dry'] }), [])
  assert.deepEqual(codes(validateSettings(climate, { modes: null })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(climate, { modes: ['off'] })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(climate, { modes: ['auto', 'heat', 'cool', 'dry', 'fan_only'] })), ['INVALID_SETTING'])
  // The drawer's fan and swing glyphs are the integration's.
  const rows = climate.drawer.sections.flatMap(section => section.rows.flatMap(row => row.kind === 'pair' ? row.rows : [row]))
  const icons = Object.fromEntries(rows.map(row => [row.arg, row.icons]))
  assert.deepEqual(icons.fanMode, climateOptionIcons.fanMode)
  assert.deepEqual(icons.swing, climateOptionIcons.swingMode)
  assert.deepEqual(icons.swingHorizontal, climateOptionIcons.swingHorizontalMode)
})

test('a list or optionIcons setting reads a declared input\'s list of strings', () => {
  const settings = (patch) => ({ ...segmented, settings: { ...segmented.settings, ...patch } })
  assert.deepEqual(codes(validateManifest(settings({ options: { ...segmented.settings.options, options: { ref: 'control.mode' } } }))), ['SETTING_OPTIONS'])
  assert.deepEqual(codes(validateManifest(settings({ icons: { ...segmented.settings.icons, options: { ref: 'other.modes' } } }))), ['SETTING_OPTIONS'])
  // offeredBy narrows fixed options only, and a fixed list needs a default.
  assert.ok(validateManifest(settings({ options: { ...segmented.settings.options, offeredBy: { ref: 'control.modes' } } })).length > 0)
  const fixed = { kind: 'list', label: 'Options', max: 2, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }
  assert.deepEqual(codes(validateManifest(settings({ options: { ...fixed, default: null } }))).includes('INVALID_SETTING'), true)
  assert.deepEqual(codes(validateManifest(settings({ options: { ...fixed, default: ['a', 'c'] } }))).includes('INVALID_SETTING'), true)
  assert.ok(validateManifest(settings({ icons: { ...segmented.settings.icons, default: { low: 'nope' } } })).length > 0)
})

test('a choice reads the Owner\'s order from a list setting and icons from an optionIcons setting', () => {
  const swap = (manifest, change) => {
    const layouts = structuredClone(manifest.layouts)
    const visit = node => {
      if (!node || typeof node !== 'object') return
      if (node.type === 'choice') change(node)
      Object.values(node).forEach(visit)
    }
    visit(layouts)
    return { ...manifest, layouts }
  }
  assert.ok(codes(validateManifest(swap(segmented, node => { node.owner = { order: { ref: '$settings.icons' } } }))).includes('OWNER_SETTING'))
  assert.ok(codes(validateManifest(swap(segmented, node => { node.owner = { icons: { ref: '$settings.show' } } }))).includes('OWNER_SETTING'))
  assert.ok(codes(validateManifest(swap(segmented, node => { node.owner = { order: { ref: 'control.modes' } } }))).includes('OWNER_SETTING'))
  assert.ok(validateManifest(swap(segmented, node => { node.appearance = 'pills' })).length > 0)
  assert.deepEqual(validateManifest(swap(segmented, node => { node.appearance = 'chips'; node.exclude = ['off'] })), [])
})

test('a preview may show list and icon settings', () => {
  const sample = { ...segmented, preview: { ...segmented.preview, settings: { options: ['high', 'low'], icons: { low: 'bedtime' } } } }
  assert.deepEqual(validateManifest(sample), [])
  assert.deepEqual(codes(checkPreview({ ...sample, preview: { ...sample.preview, settings: { options: ['low', 'low'] } } }, standardRegistry)), ['PREVIEW_SETTING'])
})

test('Climate hides its 4×4 fan stepper while the unit offers no fan modes, an empty list included, as v2 (HAK-366)', () => {
  const layout = climate.layouts.find(item => item.footprint === '4x4, 5x4')
  const fan = []
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'stepper' && node.label === 'Fan mode') fan.push(node)
    Object.values(node).forEach(visit)
  }
  visit(layout.root)
  assert.equal(fan.length, 1)
  assert.deepEqual(fan[0].when, [{ field: { ref: 'zone.fanModes.0' }, present: true }])
  assert.equal(conditionMatches(fan[0].when, { zone: { fanModes: [] } }), false)
  assert.equal(conditionMatches(fan[0].when, { zone: { fanModes: null } }), false)
  assert.equal(conditionMatches(fan[0].when, { zone: { fanModes: ['auto'] } }), true)
})

test('a condition may read a list\'s item by position, within the list\'s bound (HAK-366)', () => {
  const withWhen = when => ({ ...segmented, layouts: segmented.layouts.map(layout => ({ ...layout, root: { ...layout.root, when } })) })
  assert.deepEqual(validateManifest(withWhen([{ field: { ref: 'control.modes.0' }, present: true }])), [])
  assert.deepEqual(validateManifest(withWhen([{ field: { ref: 'control.modes.1' }, equals: 'low' }])), [])
  assert.deepEqual(validateManifest(withWhen([{ field: { ref: 'control.modes.10' }, present: true }])), [])
  // Past the list's bound, and into a field that isn't a list, a position names nothing.
  for (const past of ['control.modes.99', 'control.modes.100']) assert.ok(validateManifest(withWhen([{ field: { ref: past }, present: true }])).length > 0, past)
  assert.ok(codes(validateManifest(withWhen([{ field: { ref: 'control.mode.0' }, present: true }]))).includes('FIELD_MISSING'))
})

// Presets (HAK-491): ready-made uses of a widget, with other setting defaults and hints at the resources that suit them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findPreset, presetManifest, presetSuggestion, previewData, standardRegistry, suggestionMatches, validateManifest } from '@haku/contracts/widgets'
import { v1ConfigurationSchema } from '@haku/contracts'
import readout from '../../../examples/widgets/readout.ts'
import { chartPresets } from '../../../examples/widgets/presets.ts'

const codes = manifest => validateManifest(manifest).filter(d => d.severity === 'error').map(d => d.code + ' ' + d.path)
const withPresets = presets => ({ ...readout, presets })
const humidity = { key: 'humidity', title: 'Humidity', settings: { label: 'Humidity', icon: 'humidity_percentage', digits: 0 } }

test('Readout offers a Humidity preset that validates', () => {
  assert.deepEqual(codes(readout), [])
  const preset = findPreset(readout, 'humidity')
  assert.equal(preset.title, 'Humidity')
  assert.deepEqual(preset.suggest.deviceClass, ['humidity'])
  assert.equal(findPreset(readout, 'missing'), undefined)
  assert.equal(findPreset(readout, undefined), undefined)
})

test('a preset sets only declared settings, to allowed values', () => {
  assert.deepEqual(codes(withPresets([humidity])), [])
  assert.deepEqual(codes(withPresets([{ ...humidity, settings: { colour: 'red' } }])), ['PRESET_SETTING /presets/0/settings/colour'])
  assert.deepEqual(codes(withPresets([{ ...humidity, settings: { digits: 7 } }])), ['PRESET_SETTING /presets/0/settings/digits'])
  assert.deepEqual(codes(withPresets([{ ...humidity, settings: { icon: 'not_an_icon_name' } }])), ['PRESET_SETTING /presets/0/settings/icon'])
})

test('preset keys are distinct, hints name a declared input, and the sample is checked', () => {
  assert.ok(codes(withPresets([humidity, humidity])).some(code => code.startsWith('SCHEMA_INVALID') || code.includes('/presets')))
  assert.deepEqual(codes(withPresets([{ ...humidity, suggest: { input: 'meter', deviceClass: ['humidity'] } }])), ['PRESET_INPUT /presets/0/suggest/input'])
  assert.deepEqual(codes(withPresets([{ ...humidity, preview: { reports: { sensor: { unit: '%' } } } }])).map(code => code.split(' ')[1]),
    ['/presets/0/preview/reports/sensor/value'], 'a report without its required value fails')
  assert.ok(codes(withPresets([{ ...humidity, suggest: { deviceClass: ['Battery Level'] } }])).length > 0, 'device classes are lower_snake_case')
  assert.ok(codes(withPresets([{ ...humidity, key: 'has space' }])).length > 0)
  assert.ok(codes(withPresets([])).length > 0, 'an empty list is left out instead')
})

test('presetManifest starts the widget with the preset: defaults and preview', () => {
  const preset = findPreset(readout, 'humidity')
  const started = presetManifest(readout, preset)
  assert.equal(started.settings.label.default, 'Humidity')
  assert.equal(started.settings.icon.default, 'humidity_percentage')
  assert.equal(started.settings.digits.default, 0)
  assert.equal(started.presets, undefined, 'the preset entry lists once')
  assert.equal(started.title, readout.title)
  for (const footprint of ['1x1', '2x1', '2x2']) {
    const sample = previewData(started, footprint, standardRegistry)
    assert.equal(sample.settings.label, 'Humidity', footprint)
    assert.deepEqual(sample.reports.sensor, { value: 54, digits: 0, unit: '%', deviceClass: 'humidity' }, footprint)
  }
  assert.deepEqual(codes(started), [])
  // The widget's own preview is untouched.
  assert.equal(previewData(readout, '2x2', standardRegistry).settings.label, 'Living room')
})

test('suggestions match a device class, a unit or whole words of the name', () => {
  const suggest = presetSuggestion({ key: 'k', title: 'T', suggest: { deviceClass: ['battery'], unit: ['%'], words: ['time left'] } }, 'sensor')
  assert.equal(suggestionMatches(suggest, { label: 'Phone', deviceClass: 'battery' }), true)
  assert.equal(suggestionMatches(suggest, { label: 'Phone', deviceClass: 'temperature' }), false)
  assert.equal(suggestionMatches(suggest, { label: 'Phone', unit: '%' }), true)
  assert.equal(suggestionMatches(suggest, { label: 'Washer · Time left' }), true)
  assert.equal(suggestionMatches(suggest, { label: 'Washer timeleft' }), false)
  assert.equal(presetSuggestion({ key: 'k', title: 'T', suggest: { input: 'other', unit: ['%'] } }, 'sensor'), undefined, 'hints for another input')
  assert.equal(presetSuggestion({ key: 'k', title: 'T' }, 'sensor'), undefined)
  assert.equal(presetSuggestion(undefined, 'sensor'), undefined)
})

test('the chart presets are well formed for their widgets to take', () => {
  assert.deepEqual(Object.keys(chartPresets).sort(), ['haku.category-bars', 'haku.columns', 'haku.gauge', 'haku.usage-bars'])
  const [batteries] = chartPresets['haku.category-bars']
  assert.equal(batteries.settings.sort, 'ascending')
  assert.deepEqual(batteries.suggest.deviceClass, ['battery'])
  assert.deepEqual(chartPresets['haku.usage-bars'][0].suggest.deviceClass, ['energy'])
})

test('a placed widget keeps the preset it was added from', () => {
  const widget = { id: '00000000-0000-4000-8000-000000000001', definitionId: '00000000-0000-4000-8000-000000000002', bindings: {}, settings: {} }
  const parse = preset => v1ConfigurationSchema.safeParse({
    formatVersion: 1, defaultOrientation: 'landscape', profiles: {}, homePageId: null, pageOrder: [],
    pages: [{ id: 'home', name: 'Home', background: null, widgets: [{ ...widget, ...(preset === undefined ? {} : { preset }) }], layouts: {} }],
  }).success
  assert.equal(parse(undefined), true)
  assert.equal(parse('room-temperatures'), true)
  assert.equal(parse('no spaces'), false)
  assert.equal(parse(''), false)
})

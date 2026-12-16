// v3 icon settings (HAK-305): an Owner picks any Material Symbol, and an icon node draws it by $settings ref.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateManifest, validateSettings } from '../src/v3/index.ts'
import readout from '../../../examples/widget-v3/readout.ts'

const codes = diagnostics => diagnostics.map(item => item.code)

test('a v3 icon setting takes any Material Symbols name and an icon node can draw it by ref', () => {
  assert.deepEqual(readout.settings.icon, { kind: 'icon', label: 'Icon', default: 'device_thermostat' })
  assert.deepEqual(validateManifest(readout), [])
  assert.deepEqual(validateSettings(readout, { icon: 'mode_fan' }), [])
  assert.deepEqual(codes(validateSettings(readout, { icon: 'not-an-icon' })), ['INVALID_SETTING'])
  assert.deepEqual(codes(validateSettings(readout, { icon: 3 })), ['INVALID_SETTING'])
})

test('a v3 icon setting needs a Material Symbols default, and an icon ref must read a string', () => {
  const badDefault = { ...readout, settings: { ...readout.settings, icon: { kind: 'icon', label: 'Icon', default: 'thermo-meter' } } }
  assert.ok(validateManifest(badDefault).length > 0)
  const layouts = structuredClone(readout.layouts)
  const swap = node => {
    if (node && typeof node === 'object') {
      if (node.type === 'icon' && typeof node.name === 'object') node.name = { ref: '$settings.digits' }
      for (const child of Object.values(node)) swap(child)
    }
  }
  swap(layouts)
  assert.ok(validateManifest({ ...readout, layouts }).length > 0, 'a number setting is not an icon name')
})

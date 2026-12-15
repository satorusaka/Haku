import { bind, defineWidget, setting, templates, text, toggle } from '../src/index.ts'

// Light (ADR-032, HAK-140): a circle switch at 1×1 and a lit pill at 2×1; at 1×2, 2×2, 4×1 and 4×2 the whole tile is a
// brightness slider with an edge-lit level, and a tap toggles power. Brightness sends setLevel (HAK-99); dragging to 0
// turns the light off.
const name = setting('label')
const power = templates.Switch({ input: 'light', value: bind('light.isOn'), name, icon: 'lightbulb' })
const level = templates.Slider({
  input: 'light', action: 'setLevel', value: bind('light.level'), range: { min: 0, max: 100 }, name, icon: 'lightbulb',
  tap: { action: 'setPower', value: bind('light.isOn') },
})
const wide = level['2x2'].type === 'slider' ? { ...level['2x2'], axis: 'horizontal' as const } : level['2x2']

export default defineWidget({
  key: 'haku.light', release: '3.2.0', title: 'Light',
  inputs: { light: 'light.power.v1' },
  // showLevelMeter is no longer read (the level is the tile); it stays so existing placements keep validating.
  settings: { label: text('Name', 'Light'), showLevelMeter: toggle('Show level meter', true) },
  layouts: { '1x1': power['1x1'], '2x1': power['2x1'], '1x2': level['1x2'], '2x2': level['2x2'], '4x1': level['4x1'], '4x2': wide },
  preview: { inputs: { light: { isOn: true, level: 64 } }, actions: { light: ['setPower', 'setLevel'] } },
})

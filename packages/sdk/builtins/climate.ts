import { defineWidget, setting, templates, text } from '../src/index.ts'

// Climate (HAK-144, ADR-032) for climate.control.v1: at 4×2 the board tile, a power chip and the room on the left and the
// target stepper on the right; at 2×2 the target stepper with the name; at 2×1 a target capsule. Mode, fan and swing
// join in the More drawer (HAK-143).
const climate = templates.Climate({ input: 'climate', name: setting('label') })

export default defineWidget({
  key: 'haku.climate', release: '1.1.1', title: 'Climate',
  inputs: { climate: 'climate.control.v1' },
  settings: { label: text('Name', 'Living Room') },
  layouts: { '4x2': climate['4x2'], '2x2': climate['2x2'], '2x1': climate['2x1'] },
  preview: {
    inputs: {
      climate: {
        isOn: true, mode: 'cool', modes: ['off', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
        min: 16, max: 30, step: 0.5, fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'],
        swingHorizontal: null, swingHorizontalModes: [],
      },
    },
    actions: { climate: ['setPower', 'setTarget'] },
  },
})

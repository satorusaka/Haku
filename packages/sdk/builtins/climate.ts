import { defineWidget, list, setting, templates, text } from '../src/index.ts'

// Climate (HAK-144, ADR-032) for climate.control.v1. 4×4: the power chip, name, state and gear on top; the room temperature
// beside up to four mode chips in the middle; the fan-mode and target steppers below. 4×2: the board tile, a power chip, gear and
// the room on the left and the target stepper on the right. 2×2 is the target stepper with the name; 2×1 a target capsule.
// The Owner picks and orders the mode chips (never Off); swing joins in the More drawer (HAK-143).
const modes = [
  { value: 'auto', label: 'Auto', icon: 'climate-auto' as const },
  { value: 'heat', label: 'Heat', icon: 'fire' as const },
  { value: 'cool', label: 'Cool', icon: 'snow' as const },
  { value: 'heat_cool', label: 'Heat/Cool', icon: 'heat-cool' as const },
  { value: 'dry', label: 'Dry', icon: 'droplet' as const },
  { value: 'fan_only', label: 'Fan', icon: 'fan' as const },
]
const climate = templates.Climate({ input: 'climate', name: setting('label'), modes: setting('modes') })

export default defineWidget({
  key: 'haku.climate', release: '1.2.0', title: 'Climate',
  inputs: { climate: 'climate.control.v1' },
  settings: {
    label: text('Name', 'Living Room'),
    modes: list('Modes', modes, { max: 4, default: ['auto', 'heat', 'fan_only', 'cool'], offeredBy: { input: 'climate', field: 'modes' } }),
  },
  layouts: { '4x4': climate['4x4'], '4x2': climate['4x2'], '2x2': climate['2x2'], '2x1': climate['2x1'] },
  preview: {
    inputs: {
      climate: {
        isOn: true, mode: 'cool', modes: ['off', 'auto', 'heat', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
        min: 16, max: 30, step: 0.5, fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'],
        swingHorizontal: null, swingHorizontalModes: [],
      },
    },
    actions: { climate: ['setPower', 'setTarget', 'setMode', 'setFanMode'] },
  },
})

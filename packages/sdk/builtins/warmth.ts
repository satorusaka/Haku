import { bind, defineWidget, fallback, format, HStack, Icon, icon, Label, setting, Slider, Title, text, VStack } from '../src/index.ts'
import type { V2Expression } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Warmth (ADR-033 amendment, lights): a light's colour temperature on the tile itself, for people who set it often.
// The tile is a horizontal slider on the warm-to-cool scale across the light's own range, with a white edge at the
// light's warmth. A drag sets it; the light follows the finger. Haku DS "Catalog · Controls · HA proposal" (Warmth 4×1).
const kelvin = bind('light.warmth.kelvin')
const status: V2Expression = { bind: 'status' }
const reading = fallback(format.number(kelvin, { digits: 0, unit: 'K' }), '—')
const warmth = (lines: 1 | 2) => Slider('light', 'setWarmth', kelvin, { min: 1000, max: 12000, step: 50 }, {
  axis: 'horizontal', gradient: 'warmth', limits: { min: bind('light.warmth.min'), max: bind('light.warmth.max') },
  content: [HStack([Icon(iconSetting), VStack([
    Title(setting('label'), { lines }),
    Label(status, { when: status, lines: 1 }),
    { ...Label(reading, { lines: 1 }), when: { op: 'not', arg: status } },
  ], { gap: 0 })], { gap: 3 })],
  ...(lines === 2 ? { contentLayout: 'named' as const } : {}),
})

export default defineWidget({
  key: 'haku.warmth', release: '1.0.0', title: 'Warmth',
  inputs: { light: 'light.control.v1' },
  settings: { label: text('Name', 'Warmth'), icon: icon('Icon', 'sun') },
  layouts: { '4x1': warmth(1), '2x1': warmth(2) },
  preview: {
    inputs: { light: { isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: null, effects: [], supports: { level: true, warmth: true, effect: false } } },
    settings: { label: 'Living room' },
  },
})

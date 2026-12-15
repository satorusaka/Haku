import { and, bind, defineWidget, fallback, format, HStack, Icon, icon, Label, not, setting, Slider, Title, text, VStack } from '../src/index.ts'
import type { V2Expression } from '../src/index.ts'
import { iconSetting } from './controls.ts'

// Warmth (ADR-033 amendment, lights): a light's colour temperature on the tile itself, for people who set it often.
// The tile is a horizontal slider on the warm-to-cool scale across the light's own range, with a white edge at the
// light's warmth. A drag sets it; the light follows the finger. Haku DS "Catalog · Controls · HA proposal" (Warmth 4×1).
// It binds light.warmth.v1, which only lights with a colour temperature list, so Studio offers it for those alone.
const kelvin = bind('light.kelvin')
const isOn = bind('light.isOn')
const status: V2Expression = { bind: 'status' }
/** "3,000 K"; "Colour" while the light shows a colour. */
const reading = fallback(format.number(kelvin, { digits: 0, unit: 'K' }), 'Colour')
const warmth = (lines: 1 | 2) => Slider('light', 'setWarmth', kelvin, { min: 1000, max: 12000, step: 50 }, {
  axis: 'horizontal', gradient: 'warmth', limits: { min: bind('light.min'), max: bind('light.max') },
  content: [HStack([Icon(iconSetting), VStack([
    Title(setting('label'), { lines }),
    Label(status, { when: status, lines: 1 }),
    Label(reading, { when: and(not(status), isOn), lines: 1 }),
    Label('Off', { when: and(not(status), not(isOn)), lines: 1 }),
  ], { gap: 0 })], { gap: 3 })],
  ...(lines === 2 ? { contentLayout: 'named' as const } : {}),
})

export default defineWidget({
  key: 'haku.warmth', release: '1.1.0', title: 'Warmth',
  inputs: { light: 'light.warmth.v1' },
  settings: { label: text('Name', 'Warmth'), icon: icon('Icon', 'sunny') },
  layouts: { '4x1': warmth(1), '2x1': warmth(2) },
  preview: {
    inputs: { light: { isOn: true, kelvin: 3000, min: 2202, max: 6535 } },
    settings: { label: 'Living room' },
  },
})

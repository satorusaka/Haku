import { and, bind, Bar, defineWidget, fallback, format, HStack, Label, not, setting, Shape, Toggle, Value, VStack } from '../src/index.ts'

const reading = fallback(format.percent(bind('light.level')), bind('light.isOn'))
const power = Toggle('light', 'setPower', bind('light.isOn'))
// The accent is an LED, not a fill (design direction): it lights while the light is on.
const header = HStack([
  Label(setting('label')),
  Shape('circle', 'accent', { when: bind('light.isOn') }),
  Shape('circle', 'fillStrong', { when: not(bind('light.isOn')) }),
], { justify: 'between' })

export default defineWidget({
  key: 'haku.light', release: '2.0.0', title: 'Light',
  inputs: { light: 'light.power.v1' },
  settings: { label: 'Light', showLevelMeter: true },
  layouts: {
    '2x2': VStack([
      header,
      Value(reading, { transition: 'numberRoll' }),
      Bar(bind('light.level'), { when: and(setting('showLevelMeter'), bind('light.isOn'), bind('light.level')) }),
      power,
    ]),
    '4x2': HStack([
      VStack([header, Value(reading, { transition: 'numberRoll' })]),
      VStack([Bar(bind('light.level'), { when: and(setting('showLevelMeter'), bind('light.isOn'), bind('light.level')) }), power], { justify: 'end' }),
    ], { gap: 3, align: 'stretch' }),
    '2x1': HStack([Label(setting('label')), Value(reading, { role: 'title' }), power], { justify: 'between' }),
    '1x1': power,
  },
  preview: { inputs: { light: { isOn: true, level: 64 } }, actions: { light: ['setPower'] } },
})

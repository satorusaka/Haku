import { and, bind, Bar, defineWidget, fallback, format, HStack, Label, setting, Toggle, Value, VStack } from '../src/index.ts'

const reading = fallback(format.percent(bind('light.level')), bind('light.isOn'))
const power = Toggle('light', 'setPower', bind('light.isOn'))

export default defineWidget({
  key: 'haku.light', release: '2.0.0', title: 'Light',
  inputs: { light: 'light.power.v1' },
  settings: { label: 'Light', showLevelMeter: true },
  layouts: {
    '2x2': VStack([
      Label(setting('label')),
      Value(reading, { accent: true, transition: 'numberRoll' }),
      Bar(bind('light.level'), { when: and(setting('showLevelMeter'), bind('light.isOn'), bind('light.level')) }),
      power,
    ]),
    '2x1': HStack([Label(setting('label')), Value(reading, { role: 'title', accent: true }), power], { justify: 'between' }),
    '1x1': power,
  },
  preview: { inputs: { light: { isOn: true, level: 64 } }, actions: { light: ['setPower'] } },
})

import { and, bind, defineWidget, fallback, icon, Icon, ne, not, or, setting, templates, text, Text, VStack } from '../src/index.ts'
import { iconSetting } from './controls.ts'

const active = bind('sensor.active')
const words = bind('sensor.label')
const value = fallback(words, '—')
const useIcon = or(ne(active, null), not(words))
const layouts = templates.Readout({ label: setting('label'), nameLines: 2, value, icon: iconSetting, words: true })

export default defineWidget({
  key: 'haku.status', release: '1.1.0', title: 'Status',
  inputs: { sensor: 'sensor.state.v1' },
  settings: { label: text('Name', 'Status'), icon: icon('Icon', 'monitoring') },
  container: { lit: active },
  layouts: {
    '1x1': {
      padding: 2,
      root: VStack([
        Icon(iconSetting, { when: useIcon, label: words }),
        Text(value, { role: 'label', color: 'primary', lines: 3, when: and(not(useIcon), words) }),
      ], { align: 'center', justify: 'center' }),
    },
    ...layouts,
  },
  preview: { inputs: { sensor: { state: 'on', label: 'Open', active: true, deviceClass: 'door' } }, settings: { label: 'Front door', icon: 'door_front' } },
})

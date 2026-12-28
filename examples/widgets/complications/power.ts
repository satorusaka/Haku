import { concat, defineComplication, fmt, iconSetting, input, setting, textSetting } from 'haku-sdk/widgets'

// Whether a light, a switch or another device is on. A group says how many are.
const source = input('source', 'control.power.v1')
const settings = { label: textSetting('Name', 'On or off'), icon: iconSetting('Icon', 'power_settings_new') }
const name = setting(settings, 'label')
// A group counts what is on.
const on = source.field('members.on'), total = source.field('members.total')
const state = fmt.when([{ field: total, above: 1 }, { field: on, above: 0 }, { field: on, below: total }], concat(on, ' on'),
  fmt.when([{ field: source.field('isOn'), equals: true }], 'On', 'Off'))

export default defineComplication({
  key: 'haku.power-reading', release: '1.0.0', title: 'On or off', shape: 'inline', inputs: [source], settings,
  content: {
    icon: setting(settings, 'icon'),
    text: state,
    label: name, spoken: concat(name, ' ', state), short: name,
  },
  preview: { settings: { label: 'Lights', icon: 'lightbulb' }, reports: { source: { isOn: true, members: { total: 5, on: 3, items: [] } } } },
})

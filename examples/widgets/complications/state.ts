import { concat, defineComplication, iconSetting, input, setting, textSetting } from 'haku-sdk/widgets'

// What a door, a lock or another sensor says.
const source = input('source', 'sensor.state.v1')
const settings = { label: textSetting('Name', 'State'), icon: iconSetting('Icon', 'info') }
const name = setting(settings, 'label')

export default defineComplication({
  key: 'haku.state-reading', release: '1.0.0', title: 'State', shape: 'inline', inputs: [source], settings,
  content: {
    icon: setting(settings, 'icon'),
    text: source.field('label'),
    label: name, spoken: concat(name, ' ', source.field('label')), short: name,
  },
  preview: { settings: { label: 'Front door', icon: 'door_front' }, reports: { source: { state: 'closed', label: 'Closed', active: false } } },
})

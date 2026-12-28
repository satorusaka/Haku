import { concat, defineComplication, fmt, iconWhen, input, setting, textSetting } from 'haku-sdk/widgets'

// A thermostat’s or air conditioner’s temperature, and what it aims for.
const source = input('source', 'climate.control.v1')
const settings = { label: textSetting('Name', 'Climate') }
const name = setting(settings, 'label')
const current = source.field('current'), target = source.field('target')
const aimed = [{ field: source.field('isOn'), equals: true }, { field: target, present: true }]
const toTarget = fmt.when(aimed, concat(' to ', fmt.number(target, 1), '°'))

export default defineComplication({
  key: 'haku.climate-reading', release: '1.0.0', title: 'Climate', shape: 'inline', inputs: [source], settings,
  content: {
    icon: iconWhen([{ field: source.field('action'), equals: 'heating' }], 'mode_heat', iconWhen([{ field: source.field('action'), equals: 'cooling' }], 'mode_cool', 'thermostat')),
    text: concat(fmt.when([{ field: current, present: true }], concat(fmt.number(current, 1), '°', toTarget), fmt.when(aimed, concat(fmt.number(target, 1), '°'), fmt.when([{ field: source.field('isOn'), equals: true }], 'On', 'Off')))),
    label: name, spoken: concat(name, ' ', fmt.when([{ field: current, present: true }], concat(fmt.number(current, 1), ' degrees'), 'climate')), short: name,
  },
  preview: { settings: { label: 'Bedroom' }, reports: { source: { isOn: true, mode: 'cool', modes: ['off', 'cool'], action: 'cooling', current: 26.5, target: 24, unit: '°C', min: 16, max: 30, step: 0.5 } } },
})

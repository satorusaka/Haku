import { concat, defineComplication, fmt, iconSetting, input, setting, textSetting } from 'haku-sdk/widgets'

// Whether a blind, a gate or a garage door is open, and how far.
const source = input('source', 'cover.position.v1')
const settings = { label: textSetting('Name', 'Blind or door'), icon: iconSetting('Icon', 'blinds') }
const name = setting(settings, 'label')
const is = (state: 'open' | 'closed' | 'opening' | 'closing') => [{ field: source.field('state'), equals: state }]
const position = source.field('position')
const state = fmt.when(is('opening'), 'Opening', fmt.when(is('closing'), 'Closing', fmt.when(is('closed'), 'Closed',
  fmt.when([{ field: position, above: 0 }, { field: position, below: 100 }], concat(position, '% open'), 'Open'))))

export default defineComplication({
  key: 'haku.cover-reading', release: '1.0.0', title: 'Blind or door', shape: 'inline', inputs: [source], settings,
  content: {
    icon: setting(settings, 'icon'),
    text: state,
    label: name, spoken: concat(name, ' ', state), short: name,
  },
  preview: { settings: { label: 'Blinds' }, reports: { source: { state: 'open', position: 40, supports: { open: true, close: true, stop: true, position: true } } } },
})

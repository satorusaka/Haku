import { bind, defineWidget, fallback, fromInput, includes, item, list, optionIcons, setting, templates, text } from '../src/index.ts'

// Mode (ADR-033): one option from a list, as control.mode.v1: a select, a fan preset. A 4×1 segmented control (HAK-142) of
// up to five options, the current one lit; each is a target. The Owner picks and orders the options; left alone, the tile
// follows the device's own list, and an option the device no longer reports is skipped. Options keep the device's own
// text, except Home Assistant's fan_only and heat_cool, named as Climate names them. Common climate modes draw an icon
// over their label; any other option (a fan preset) shows its label alone, unless the Owner picks an icon for it in Studio
// (HAK-151), which also wins over the built-in one. A list longer than five shows its first five until the More drawer
// lands (HAK-143).
export default defineWidget({
  key: 'haku.mode', release: '1.3.0', title: 'Mode',
  inputs: { control: 'control.mode.v1' },
  settings: {
    label: text('Name', 'Mode'),
    options: list('Options', fromInput('control', 'modes'), { max: 5, default: null }),
    icons: optionIcons('Icons', fromInput('control', 'modes')),
  },
  layouts: templates.Mode({
    input: 'control', action: 'setMode', value: bind('control.mode'), options: fallback(setting('options'), bind('control.modes')),
    where: includes(bind('control.modes'), item()), case: 'original',
    icons: { auto: 'climate-auto', cool: 'snow', heat: 'fire', heat_cool: 'heat-cool', dry: 'droplet', fan: 'fan', fan_only: 'fan', off: 'power', eco: 'leaf', sleep: 'moon' },
    iconSetting: 'icons', labels: { fan_only: 'Fan', heat_cool: 'Heat/Cool' }, show: 'both',
  }),
  preview: { inputs: { control: { mode: 'Auto', modes: ['Auto', 'Low', 'Medium', 'High'] } }, actions: { control: ['setMode'] } },
})

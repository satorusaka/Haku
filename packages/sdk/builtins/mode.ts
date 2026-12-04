import { bind, defineWidget, fallback, fromInput, includes, item, list, optionIcons, setting, templates, text } from '../src/index.ts'

// Mode (ADR-033): one option from a list, as control.mode.v1: a select, a climate unit's mode, a fan preset. A 4×1
// segmented control (HAK-142) of up to five options, the current one lit; each is a target. The Owner picks and orders
// the options; left alone, the tile follows the device's own list, and an option the device no longer reports is
// skipped. Each option's icon and name come from the device's report (ADR-036): Home Assistant names its own climate
// modes and draws icons for them, while a select's options keep their own text and show no icon. The Owner may pick an
// icon for any option in Studio (HAK-151), which wins over the device's. A list longer than five shows its first five
// until the More drawer lands (HAK-143).
export default defineWidget({
  key: 'haku.mode', release: '1.4.0', title: 'Mode',
  inputs: { control: 'control.mode.v1' },
  settings: {
    label: text('Name', 'Mode'),
    options: list('Options', fromInput('control', 'modes'), { max: 5, default: null }),
    icons: optionIcons('Icons', fromInput('control', 'modes')),
  },
  layouts: templates.Mode({
    input: 'control', action: 'setMode', value: bind('control.mode'), options: fallback(setting('options'), bind('control.modes')),
    where: includes(bind('control.modes'), item()), case: 'original', iconSetting: 'icons', show: 'both',
  }),
  preview: { inputs: { control: { mode: 'Auto', modes: ['Auto', 'Low', 'Medium', 'High'] } }, actions: { control: ['setMode'] } },
})

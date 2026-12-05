import { bind, choice, defineWidget, fallback, fromInput, includes, item, list, optionIcons, setting, templates, text } from '../src/index.ts'

// Segmented Control chooses from control.mode.v1 (ADR-033). Each footprint shows the first eligible choices in the
// Owner's order, or the device's order when following the device. Names and icons come from the report (ADR-036),
// and the Owner may override the icons in Studio (HAK-151).
export default defineWidget({
  key: 'haku.mode', release: '1.6.0', title: 'Segmented Control',
  inputs: { control: 'control.mode.v1' },
  settings: {
    label: text('Name', 'Segmented Control'),
    show: choice('Show', [
      { value: 'both', label: 'Both' }, { value: 'label', label: 'Label' }, { value: 'icon', label: 'Icon' },
    ], 'both'),
    options: list('Options', fromInput('control', 'modes'), { max: 16, default: null }),
    icons: optionIcons('Icons', fromInput('control', 'modes')),
  },
  layouts: templates.SegmentedControl({
    input: 'control', action: 'setMode', value: bind('control.mode'), options: fallback(setting('options'), bind('control.modes')),
    where: includes(bind('control.modes'), item()), case: 'original', iconSetting: 'icons', show: 'both', showSetting: 'show',
  }),
  preview: { inputs: { control: { mode: 'Auto', modes: ['Auto', 'Low', 'Medium', 'High'] } }, actions: { control: ['setMode'] } },
})

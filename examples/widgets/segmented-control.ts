// Segmented Control (HAK-294): v2's Segmented Control (HAK-142). Each footprint shows the first options in the
// Owner's order (or the device's, while they follow it) as flush segments with the current one lit; the drawer, which a
// long press opens, holds every option the Owner shows. Names and icons come from the device (ADR-036), and the Owner may
// pick other icons (HAK-151, HAK-352). A rounded rect at every size: mode tiles are not capsules.
import { bleed, choice, choiceRow, choiceSetting, drawer, input, listSetting, modify, optionIconsSetting, section, setting, textSetting, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

const control = input('control', 'control.mode.v1')
const settings = {
  label: textSetting('Name', 'Segmented Control'),
  show: choiceSetting('Show', 'both', [
    { value: 'both', label: 'Both' }, { value: 'label', label: 'Label' }, { value: 'icon', label: 'Icon' },
  ]),
  // v2's Options and Icons (HAK-352): which options show and in what order (null follows the device), and an icon per option.
  options: listSetting('Options', control.field('modes'), { max: 16 }),
  icons: optionIconsSetting('Icons', control.field('modes')),
}
const mode = control.field('mode')
const modes = control.field('modes')
const reported = { labels: control.field('labels'), icons: control.field('icons') }
const owner = { order: setting(settings, 'options'), icons: setting(settings, 'icons') }
const show = setting(settings, 'show')

/** The segments at one footprint, edge to edge: v2 drew them flush with the tile's edges. */
const segments = (limit: number, arrangement?: 'stack' | 'balanced') => modify(choice(mode, control.action('setMode'), {
  label: 'Segmented Control', arg: 'mode', options: modes, reported, owner, show, limit, ...(arrangement ? { arrangement } : {}),
}), bleed('all'))

const base = widget('demo.segmented-control', '1.0.0', 'Segmented Control', [control], {
  '4x1, 5x1, 6x1, 7x1, 8x1': segments(5),
  '3x2, 4x2, 5x2, 6x2, 4x3, 6x3': segments(10, 'balanced'),
  '2x2': segments(2, 'stack'),
  '2x1': segments(2),
  '1x1': segments(1),
}, settings, undefined, drawer([
  section(undefined, choiceRow('Options', mode, control.action('setMode'), { arg: 'mode', options: modes, reported, owner })),
], setting(settings, 'label')))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Fan speed' }, reports: { control: { mode: 'low', modes: ['off', 'low', 'medium', 'high', 'turbo', 'auto', 'sleep'], labels: { turbo: 'Boost' }, icons: { off: 'power_settings_new', sleep: 'bedtime', auto: 'mode_fan' } } } })

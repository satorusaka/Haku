import { climateOptionIcons } from '@haku/contracts'
import { bind, Choice, defineWidget, DrawerStepper, DrawerToggle, fromInput, item, list, ne, optionIcons, Pair, Section, setting, templates, text } from '../src/index.ts'

// Climate (HAK-144, ADR-032) for climate.control.v1. 4×4: the power chip, name, state and More button on top; the room temperature
// beside up to four mode chips in the middle; the fan-mode and target steppers below. 4×2: the board tile, a power chip, More and
// the room on the left and the target stepper on the right. 2×2 is the 4×2's left half (power, More, name and state); 2×1 is laid
// out as the Icon Switch, a power toggle with the mode's glyph, the name and the state.
// The Owner picks and orders the mode chips (never Off). The More drawer (HAK-143) holds every setting the unit has: power and
// the target first, then every mode it offers but off, the fan mode and swing; 2×2 opens it from its More button, and 2×1 by
// long-press. Mode, fan and swing options show the icon the Owner picked for them, else the one the unit reports, else the
// glyph the Home Assistant integration gives that option (climateOptionIcons).
const modes = [
  { value: 'auto', label: 'Auto', icon: 'thermostat_auto' as const },
  { value: 'heat', label: 'Heat', icon: 'local_fire_department' as const },
  { value: 'cool', label: 'Cool', icon: 'ac_unit' as const },
  { value: 'heat_cool', label: 'Heat/Cool', icon: 'swap_vert' as const },
  { value: 'dry', label: 'Dry', icon: 'water_drop' as const },
  { value: 'fan_only', label: 'Fan', icon: 'mode_fan' as const },
]
// Home Assistant's swing values by name, as its climate card shows them; any other value reads with its underscores as spaces.
const swingLabels = {
  off: 'Off', on: 'On', both: 'Both', vertical: 'Vertical', horizontal: 'Horizontal', up_down_auto: 'Up/down auto',
  highest: 'Highest', middle: 'Middle', normal: 'Normal', lowest: 'Lowest', '3d_auto': '3D auto',
}
const swingHorizontalLabels = {
  off: 'Off', on: 'On', left_right_auto: 'Auto swing', left_left: 'Left–Left', left_center: 'Left–Center', center_center: 'Center–Center',
  center_right: 'Center–Right', right_right: 'Right–Right', left_right: 'Wide', right_left: 'Spot', '3d_auto': '3D auto',
}
const choice = (label: string, action: string, field: string, list: string, options: Parameters<typeof Choice>[5] = {}) =>
  Choice(label, 'climate', action, bind(`climate.${field}`), `climate.${list}`, options)
const drawer = {
  sections: [
    Section(undefined, [
      DrawerToggle('Power', 'climate', 'setPower', bind('climate.isOn')),
      DrawerStepper('Target', 'climate', 'setTarget', bind('climate.target'), { min: -100, max: 200, step: 0.5 }, {
        unit: '°', limits: { min: bind('climate.min'), max: bind('climate.max'), step: bind('climate.step') },
      }),
    ]),
    Section('Mode', [choice('Mode', 'setMode', 'mode', 'modes', {
      where: ne(item(), 'off'),
      labels: Object.fromEntries(modes.map(mode => [mode.value, mode.label])),
      icons: Object.fromEntries(modes.map(mode => [mode.value, mode.icon])),
      iconSetting: 'modeIcons',
    })]),
    Section('Fan', [choice('Fan', 'setFanMode', 'fanMode', 'fanModes', { labels: { medium: 'Mid' }, icons: climateOptionIcons.fanMode, iconSetting: 'fanIcons' })]),
    Section('Swing', [Pair(
      choice('Up/down', 'setSwing', 'swing', 'swingModes', { labels: swingLabels, icons: climateOptionIcons.swingMode, iconSetting: 'swingIcons' }),
      choice('Left/right', 'setSwingHorizontal', 'swingHorizontal', 'swingHorizontalModes', {
        labels: swingHorizontalLabels, icons: climateOptionIcons.swingHorizontalMode, iconSetting: 'swingHorizontalIcons',
      }),
    )]),
  ],
}
const climate = templates.Climate({ input: 'climate', name: setting('label'), modes: setting('modes'), modeIcons: 'modeIcons', nameLines: 2 })

export default defineWidget({
  key: 'haku.climate', release: '1.5.0', title: 'Climate',
  inputs: { climate: 'climate.control.v1' },
  settings: {
    label: text('Name', 'Living Room'),
    modes: list('Modes', modes, { max: 4, default: ['auto', 'heat', 'fan_only', 'cool'], offeredBy: { input: 'climate', field: 'modes' } }),
    modeIcons: optionIcons('Mode icons', fromInput('climate', 'modes')),
    fanIcons: optionIcons('Fan icons', fromInput('climate', 'fanModes')),
    swingIcons: optionIcons('Swing up/down icons', fromInput('climate', 'swingModes')),
    swingHorizontalIcons: optionIcons('Swing left/right icons', fromInput('climate', 'swingHorizontalModes')),
  },
  drawer,
  layouts: { '4x4': climate['4x4'], '4x2': climate['4x2'], '2x2': climate['2x2'], '2x1': climate['2x1'] },
  preview: {
    inputs: {
      climate: {
        isOn: true, mode: 'cool', modes: ['off', 'auto', 'heat', 'cool', 'dry', 'fan_only'], action: 'cooling', current: 33.5, target: 24, unit: '°C',
        min: 16, max: 30, step: 0.5, fanMode: 'auto', fanModes: ['auto', 'low', 'high'], swing: 'off', swingModes: ['off', 'vertical'],
        swingHorizontal: 'off', swingHorizontalModes: ['off', 'horizontal'],
      },
    },
    actions: { climate: ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal'] },
  },
})

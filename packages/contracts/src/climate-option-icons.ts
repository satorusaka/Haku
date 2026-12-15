// The glyphs Haku gives a climate unit's options, by Home Assistant's option names. The Home Assistant integration reports
// them on a unit's mode parts (ADR-036), and the built-in Climate widget draws them in its More drawer, so a fan speed or
// swing direction looks the same in both.
import type { IconName } from './icons.ts'

type Icons = Readonly<Record<string, IconName>>

export const climateOptionIcons = {
  hvacMode: { off: 'power_settings_new', heat: 'local_fire_department', cool: 'ac_unit', heat_cool: 'swap_vert', auto: 'thermostat_auto', dry: 'water_drop', fan_only: 'mode_fan' },
  fanMode: {
    auto: 'mode_fan', on: 'mode_fan', off: 'power_settings_new', quiet: 'volume_down', low: 'speed_2', medium: 'speed_3', high: 'speed_4',
    middle: 'speed_3', top: 'speed_4', focus: 'fan_focus', diffuse: 'fan_indirect',
  },
  swingMode: {
    off: 'power_settings_new', on: 'swap_vertical_circle', both: '3d_rotation', vertical: 'swap_vertical_circle', horizontal: 'swap_horizontal_circle',
    up_down_auto: 'swap_vertical_circle', highest: 'vertical_align_top', middle: 'vertical_align_center', lowest: 'vertical_align_bottom', '3d_auto': '3d_rotation',
  },
  swingHorizontalMode: {
    off: 'power_settings_new', on: 'swap_horizontal_circle', left_right_auto: 'swap_horizontal_circle', left_left: 'arrow_back',
    left_center: 'south_west', center_center: 'arrow_downward', center_right: 'south_east', right_right: 'arrow_forward',
    left_right: 'arrows_outward', right_left: 'horizontal_align_center', '3d_auto': '3d_rotation',
  },
} as const satisfies Record<string, Icons>

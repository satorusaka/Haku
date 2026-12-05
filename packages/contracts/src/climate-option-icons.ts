// The glyphs Haku gives a climate unit's options, by Home Assistant's option names. The Home Assistant integration reports
// them on a unit's mode parts (ADR-036), and the built-in Climate widget draws them in its More drawer, so a fan speed or
// swing direction looks the same in both.
import type { V2IconName } from './v2-icons.ts'

type Icons = Readonly<Record<string, V2IconName>>

export const climateOptionIcons = {
  hvacMode: { off: 'power', heat: 'fire', cool: 'snow', heat_cool: 'heat-cool', auto: 'climate-auto', dry: 'droplet', fan_only: 'fan' },
  fanMode: {
    auto: 'fan', on: 'fan', off: 'power', quiet: 'volume-low', low: 'speed-low', medium: 'speed-medium', high: 'speed-high',
    middle: 'speed-medium', top: 'speed-high', focus: 'fan-focus', diffuse: 'fan-diffuse',
  },
  swingMode: {
    off: 'power', on: 'swing-vertical', both: 'swing-3d', vertical: 'swing-vertical', horizontal: 'swing-horizontal',
    up_down_auto: 'swing-vertical', highest: 'vertical-top', middle: 'vertical-middle', lowest: 'vertical-bottom', '3d_auto': 'swing-3d',
  },
  swingHorizontalMode: {
    off: 'power', on: 'swing-horizontal', left_right_auto: 'swing-horizontal', left_left: 'arrow-left',
    left_center: 'arrow-down-left', center_center: 'arrow-down', center_right: 'arrow-down-right', right_right: 'arrow-right',
    left_right: 'arrows-outward', right_left: 'horizontal-center', '3d_auto': 'swing-3d',
  },
} as const satisfies Record<string, Icons>

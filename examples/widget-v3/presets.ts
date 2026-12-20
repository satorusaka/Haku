import type { V3Preset } from '@haku/sdk/v3'

// Chart presets (HAK-491): ready-made uses of the chart built-ins that the Add widget panel lists as their own entries.
// A preset is the same widget with other setting defaults and hints at the resources that suit it (any resource with the
// input's capability can still be bound). Attach a widget's list with `presets()` on its finished package:
//
//   import { presets } from '@haku/sdk/v3'
//   import { chartPresets } from './presets.ts'
//   export default presets(preview(base, sample), chartPresets['haku.category-bars'])
//
// The setting keys below are the ones the chart widgets are planned with. If a widget names a setting otherwise, rename
// it here: validation fails a preset that sets an undeclared setting or a value outside its domain (PRESET_SETTING), so
// `node dev/v3/build-builtins.mjs` says which. Hints whose input doesn't exist fail too (PRESET_INPUT); without `input`
// they apply to every input.

/** Batteries: every battery, lowest first, red under 20%. Its card's sample names the list input `sensors`; rename it with the input. */
const batteries: V3Preset = {
  key: 'batteries', title: 'Batteries',
  settings: { label: 'Batteries', icon: 'battery_full', min: 0, max: 100, sort: 'ascending', limit: 20 },
  suggest: { deviceClass: ['battery'], words: ['battery'] },
  preview: { reports: { sensors: { entries: [
    { value: 12, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p1', name: 'Front door lock', color: 'red', index: 0, availability: 'ready' } },
    { value: 38, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p2', name: 'Hall motion', color: 'amber', index: 1, availability: 'ready' } },
    { value: 64, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p3', name: 'Remote', color: 'blue', index: 2, availability: 'ready' } },
    { value: 91, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p4', name: 'Phone', color: 'green', index: 3, availability: 'ready' } },
  ] } } },
}

/** Room temperatures: one column per room. */
const roomTemperatures: V3Preset = {
  key: 'room-temperatures', title: 'Room temperatures',
  settings: { label: 'Rooms', icon: 'device_thermostat' },
  suggest: { deviceClass: ['temperature'], unit: ['°C', '°F'] },
}

/** Washer: time left or progress, as a tick meter. */
const washer: V3Preset = {
  key: 'washer', title: 'Washer',
  settings: { label: 'Washer', icon: 'local_laundry_service', style: 'ticks' },
  suggest: { deviceClass: ['duration'], unit: ['min', 'h', '%'], words: ['remaining', 'time left', 'progress', 'washer', 'washing machine'] },
}

/** Energy today: hour-by-hour use from an energy meter's history (history.delta.v1). */
const energyToday: V3Preset = {
  key: 'energy-today', title: 'Energy today',
  settings: { label: 'Energy today', icon: 'bolt' },
  suggest: { deviceClass: ['energy'], unit: ['kWh', 'Wh', 'MWh'] },
}

/** Presets by the key of the built-in widget they belong to. */
export const chartPresets = {
  'haku.category-bars': [batteries],
  'haku.columns': [roomTemperatures],
  'haku.gauge': [washer],
  'haku.usage-bars': [energyToday],
} satisfies Record<string, V3Preset[]>

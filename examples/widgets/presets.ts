import type { WidgetPreset } from 'haku-sdk/widgets'

// Chart presets (HAK-491): ready-made uses of the chart built-ins that the Add widget panel lists as their own entries.
// A preset is the same widget with other setting defaults and hints at the resources that suit it (any resource with the
// input's capability can still be bound). Attach a widget's list with `presets()` on its finished package:
//
//   import { presets } from 'haku-sdk/widgets'
//   import { chartPresets } from './presets.ts'
//   export default presets(preview(base, sample), chartPresets['haku.category-bars'])
//
// The setting keys are the widgets' own: validation fails a preset that sets an undeclared setting or a value outside its
// domain (PRESET_SETTING), so `node dev/widgets/build-builtins.mjs` says which. Hints whose input doesn't exist fail too
// (PRESET_INPUT); without `input` they apply to every input.

/** Batteries: every battery, lowest first, red under 20%, on haku.category-bars (list input `levels`). */
const batteries: WidgetPreset = {
  key: 'batteries', title: 'Batteries',
  settings: { label: 'Batteries', icon: 'battery_full', color: 'grey', min: 0, max: 100, sort: 'ascending', low: 20 },
  suggest: { deviceClass: ['battery'], words: ['battery'] },
  preview: { reports: { levels: { entries: [
    { value: 12, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p1', name: 'Front door lock', color: 'red', index: 0, availability: 'ready' } },
    { value: 38, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p2', name: 'Hall motion', color: 'amber', index: 1, availability: 'ready' } },
    { value: 64, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p3', name: 'Remote', color: 'blue', index: 2, availability: 'ready' } },
    { value: 91, unit: '%', digits: 0, deviceClass: 'battery', entry: { key: 'p4', name: 'Phone', color: 'green', index: 3, availability: 'ready' } },
  ] } } },
}

/** Room temperatures: one column per room on haku.columns, the warmest in full colour. */
const roomTemperatures: WidgetPreset = {
  key: 'room-temperatures', title: 'Room temperatures',
  settings: { label: 'Rooms', icon: 'device_thermostat', highlight: 0 },
  suggest: { deviceClass: ['temperature'], unit: ['°C', '°F'] },
}

/** Washer: time left or progress, as a tick meter on haku.gauge. */
const washer: WidgetPreset = {
  key: 'washer', title: 'Washer',
  settings: { label: 'Washer', icon: 'local_laundry_service', style: 'ticks' },
  suggest: { deviceClass: ['duration'], unit: ['min', 'h', '%'], words: ['remaining', 'time left', 'progress', 'washer', 'washing machine'] },
}

/** Energy today: hour-by-hour use from an energy meter's history (history.delta.v1) on haku.usage-bars. */
const energyToday: WidgetPreset = {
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
} satisfies Record<string, WidgetPreset[]>

import { bind, defineWidget, fallback, format, setting, templates, text } from '../src/index.ts'

// Readout (ADR-033): a sensor's number, as sensor.number.v1: a temperature, a humidity, a power draw. A large value
// and a mono label on the surface, no well. The label defaults to the resource's name.
const layouts = templates.Readout({
  label: setting('label'), nameLines: 2,
  value: fallback(format.number(bind('sensor.value'), { digits: 1 }), '—'),
  unit: bind('sensor.unit'),
})

export default defineWidget({
  key: 'haku.readout', release: '1.1.0', title: 'Readout',
  inputs: { sensor: 'sensor.number.v1' },
  settings: { label: text('Name', 'Readout') },
  layouts,
  preview: { inputs: { sensor: { value: 22.8, unit: '°C' } } },
})

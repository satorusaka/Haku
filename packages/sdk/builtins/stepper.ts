import { bind, defineWidget, setting, templates, text } from '../src/index.ts'

// Stepper (ADR-033): a settable number, as control.number.v1: a target humidity, a timer, an input_number. Tap a half
// to step, hold to repeat; the stepper keeps to the number's own range and step. The label defaults to the resource's
// name.
const field = (name: string) => bind(`control.${name}`)
const layouts = templates.Stepper({
  input: 'control', action: 'setValue', value: field('value'), range: { min: -1_000_000, max: 1_000_000, step: 1 }, name: setting('label'), nameLines: 2,
  limits: { min: field('min'), max: field('max'), step: field('step') },
})

export default defineWidget({
  key: 'haku.stepper', release: '1.1.0', title: 'Stepper',
  inputs: { control: 'control.number.v1' },
  settings: { label: text('Name', 'Stepper') },
  layouts,
  preview: { inputs: { control: { value: 45, min: 0, max: 100, step: 5, unit: '%' } }, actions: { control: ['setValue'] } },
})

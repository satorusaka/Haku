// Stepper (HAK-293): v2's haku.stepper (ADR-033), for control.number.v1: a target humidity, a timer, an
// input_number. Tap − or + to step, hold to repeat; it keeps to the number's own range and step. A 2×1 pill holds − value
// +; at 2×2 the name and value sit on the left with + over − on the right, split by a hairline.
import { bleed, capsule, icon, input, modify, setting, stack, stepper, text, textSetting, value, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetRef } from 'haku-sdk/widgets'

const control = input('control', 'control.number.v1')
const fields = control as unknown as { field: (name: string) => WidgetRef; action: (name: string) => { input: string; name: string } }
const settings = { label: textSetting('Name', 'Stepper') }
const domain = { min: fields.field('min'), max: fields.field('max'), step: fields.field('step') }
const glyphs = { decrement: icon('remove', undefined, 24), increment: icon('add', undefined, 24) }

const base = widget('demo.stepper', '1.0.0', 'Stepper', [control], {
  '2x1..4x1': capsule(modify(stepper(fields.field('value'), fields.action('setValue'), {
    label: 'Stepper', arg: 'value', domain, plain: true, ...glyphs,
    style: s => value(s.value, { typography: { size: 24, weight: 'thin' } }),
  }), bleed('all'))),
  '2x2': modify(stepper(fields.field('value'), fields.action('setValue'), {
    label: 'Stepper', arg: 'value', domain, plain: true, axis: 'vertical', controls: 'trailing', ...glyphs,
    style: s => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
      text(setting(settings, 'label'), 'title', { size: 16, weight: 'medium', lines: 2 }),
      value(s.value, { typography: { size: 32, weight: 'thin' } })),
  }), bleed('all')),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Humidity' }, reports: { control: { value: 45, min: 0, max: 100, step: 5, unit: '%' } } })

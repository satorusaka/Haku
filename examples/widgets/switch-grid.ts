// Switches (HAK-482): a grid of switches over a list input. The Owner binds up to eight lights to one input; the widget
// repeats a cell per entry, each with the light's name, a strip in its entry colour and a switch that acts on that light
// alone. The host keeps each cell's pressed, pending and failed state apart, and grants each light's actions on its own.
// An example only: not a built-in.
import { input, modify, padding, preview, repeatList, rule, stack, text, toggle, tone, frame, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

const lights = input('lights', 'light.power.v1', { multiple: { max: 8 } })

const cell = (light: Readonly<Record<string, WidgetRef>>): WidgetNode => modify(stack({ axis: 'vertical', align: 'start', justify: 'between', gap: 6, fill: true },
  modify(rule(), tone(light['entry.color']!), frame({ height: 3 })),
  text(light['entry.name']!, 'name', { lines: 1 }),
  toggle(light.isOn!, lights.action('setPower'), { arg: 'isOn', label: 'Power' }),
), padding(4))

const base = widget('examples.switch-grid', '1.0.0', 'Switches', [lights], {
  '4x2': repeatList(lights.entries, { limit: 4, axis: 'horizontal', fill: true, gap: 8, item: cell }),
  '4x4': repeatList(lights.entries, { limit: 8, axis: 'vertical', fill: true, gap: 8, item: cell }),
})

// Made-up lights for the catalog and the loading skeleton (doc 30): one list entry per light, the third offline.
const entry = (index: number, name: string, color: string, isOn: boolean | undefined) => ({
  ...(isOn === undefined ? {} : { isOn, level: isOn ? 80 : 0 }),
  entry: { key: 'preview-light-' + index, name, color, index, availability: isOn === undefined ? 'unavailable' : 'ready' },
})
export default preview(base, { ...moment, reports: { lights: { entries: [
  entry(0, 'Kitchen', 'amber', true), entry(1, 'Hall', 'blue', false), entry(2, 'Porch', 'red', undefined), entry(3, 'Study', 'green', true),
] } } })

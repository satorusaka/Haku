import {
  type WidgetRef, arc, glide, group, input, mapClamp, numberSetting, scene, setting, stack, text, value, widget, preview
} from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// Three daily goals as concentric rings: a second geometry consumer after the Watch, using arcs with round caps.
const steps = input('steps', 'sensor.number.v1')
const active = input('active', 'sensor.number.v1')
const water = input('water', 'sensor.number.v1')
const settings = {
  steps: numberSetting('Step goal', 8000, 1000, 30000, 500),
  active: numberSetting('Active minutes goal', 30, 5, 180, 5),
  water: numberSetting('Water goal (glasses)', 8, 1, 20),
}
const goals = [
  { source: steps, goal: setting(settings, 'steps'), radius: 42, opacity: 1 },
  { source: active, goal: setting(settings, 'active'), radius: 30, opacity: .72 },
  { source: water, goal: setting(settings, 'water'), radius: 18, opacity: .48 },
] as const

// Each ring starts at twelve o'clock and closes at its goal; the track shows the rest. Progress past the goal stays full.
const rings = scene([100, 100], goals.map(({ source, goal, radius, opacity }) => group([
  arc([50, 50], radius, -90, 360, 'track', 9),
  // Progress glides along the ring when a new count arrives.
  glide(arc([50, 50], radius, -90, mapClamp(source.field('value'), 0, goal, 0, 360), 'accent', 9)),
], { opacity })), {
  equivalent: steps.field('value'), unit: 'steps', fallback: 'Goals unavailable',
})

const reading = (label: string, reported: WidgetRef) => stack({ axis: 'vertical', align: 'start', gap: 0 },
  text(label, 'label', { size: 11, weight: 'regular' }),
  value(reported, { digits: 0, fallback: '—', typography: { size: 20, weight: 'light' } }),
)

const base = widget('demo.activity', '1.0.0', 'Daily goals', [steps, active, water], {
  '2x2': rings,
  '4x2': {
    root: stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 16, fill: true },
      rings,
      stack({ axis: 'vertical', align: 'start', justify: 'center', gap: 6 },
        reading('Steps', steps.field('value')), reading('Active minutes', active.field('value')), reading('Water', water.field('value'))),
    ),
  },
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { steps: { value: 6240, digits: 0, unit: 'steps' }, active: { value: 41, digits: 0, unit: 'min' }, water: { value: 3, digits: 0, unit: 'glasses' } } })

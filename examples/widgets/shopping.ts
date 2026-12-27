import {
  add, circle, compare, div, frame, glide, group, level, modify, mul, over, padding, paint, preview, rect, scene, sceneSize, select, setting, stack, text, textSetting, value, when, widget,
} from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { check, left, lists, openOnly, palette, tasks, type Task } from './to-do-parts.ts'

// Shopping (HAK-737): a list as pills, which fill when tapped and make room for the rest. Dates don't matter in a shop.

const settings = { label: textSetting('Name', 'Shopping', { maxLength: 40 }) }
type Inset = { horizontal: number; vertical: number }
const rounded = (words: Parameters<typeof text>[0], size: number, weight = 500) => text(words, 'body', { family: 'rounded', size, weight, lines: 1 })

/** A pill that fills from its start. */
const pill = (size: number, inset: Inset) => (task: Task) => check(task, on => modify(
  stack({ axis: 'horizontal', gap: 0 },
    when(rounded(task.title!, size), { field: on, equals: false }), when(paint(rounded(task.title!, size), 'onTick'), { field: on, equals: true })),
  padding(inset),
  over(scene('fill', [
    group([rect(0, 0, sceneSize.width, sceneSize.height, 'accent', div(sceneSize.height, 2))], { opacity: 0.2 }),
    group([glide(circle([0, div(sceneSize.height, 2)], mul(sceneSize.width, select(on, 1.06, 0)), 'accent'))], { clip: 'pill' }),
  ], { equivalent: 'Pill', clips: { pill: { type: 'rect', x: 0, y: 0, width: sceneSize.width, height: sceneSize.height, radius: div(sceneSize.height, 2) } } }), { behind: true })))

/** How much of the list is in the basket. */
const bar = left(done => stack({ axis: 'vertical', align: 'stretch' }, modify(scene('fill', [
  group([rect(0, 0, sceneSize.width, sceneSize.height, 'accent', div(sceneSize.height, 2))], { opacity: 0.2 }),
  glide(rect(0, 0, mul(sceneSize.width, div(done, add(done, select(compare('gt', lists.all('open'), 0), lists.all('open'), 1)))), sceneSize.height, 'accent', div(sceneSize.height, 2))),
], { equivalent: done }), frame({ width: 'fill', height: 5 }))), task => [{ field: task.done!, equals: true }])

const basket = (size: number): WidgetNode => stack({ axis: 'vertical', align: 'center', justify: 'center' }, rounded('All in the basket', size))
const layout = (size: number, inset: Inset, gap: number) => ({ root: stack({ axis: 'vertical', align: 'stretch', gap: 10, fill: true },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 12 }, text(setting(settings, 'label'), 'body', { size: 16, weight: 500, lines: 1 }),
    stack({ axis: 'horizontal', align: 'baseline', gap: 4 }, value(lists.all('open'), { digits: 0, level: 'secondary', typography: { family: 'mono', size: 11 } }), level(text('left', 'label', { family: 'mono', size: 11 }), 'secondary'))),
  tasks({ limit: 60, flow: { gap }, filter: openOnly, row: pill(size, inset), empty: basket(size * 1.6) }), bar) })

const shopping = widget('haku.shopping', '1.0.0', 'Shopping', [lists], {
  '3x2..8x3': layout(13.5, { horizontal: 12, vertical: 6 }, 6),
  '3x4..8x8': layout(15, { horizontal: 14, vertical: 8 }, 7),
}, settings, palette)

const items = ['6 bananas', 'Spinach', '4 limes', 'Sourdough', '2 oat milk', 'Greek yoghurt', 'Eggs', 'Salmon', 'Basil', 'Olive oil', 'Dish soap', 'Coffee', 'Rice', 'Tofu', 'Butter', 'Garlic', 'Tea']
  .map((title, index) => ({ id: `s${index}`, title, done: index > 13, due: null }))
export default preview(shopping, { ...moment, settings: { label: 'Shopping' }, reports: { lists: { entries: [
  { entry: { key: 'shopping', name: 'Shopping list', color: 'amber', index: 0, availability: 'ready' }, open: 14, items },
] } } })

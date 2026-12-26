// Trial to-do widgets for P-HAK-32, drawn with the SDK: A the handwritten line, D shopping pills, F the Full Page.
// The list, its colour and the counts come from the planned `tasks.list.v1`; the lines, ticks and fills are drawn here.
import {
  arc, circle, clamp, clock, column, compare, div, fitList, frame, group, glide, input, level, modify, mul, over, padding, paint, path, pen, rect, rule, scene, sceneLine, sceneSize, select,
  stack, sub, text, toggle, tone, value, when, widget, type WidgetNode, type WidgetRef,
} from 'haku-sdk/widgets'
import { standardRegistry, type WidgetRegistry } from '@haku/contracts/widgets'

const task = {
  type: 'object', required: ['id', 'title', 'done'],
  properties: {
    id: { type: 'string', maxLength: 64 }, title: { type: 'string', maxLength: 200 }, done: { type: 'boolean' },
    dueAt: { type: 'string', maxLength: 40, nullable: true }, color: { type: 'integer', minimum: 0, maximum: 7 },
  },
}
export const registry = {
  ...standardRegistry,
  'tasks.list.v1': {
    name: 'tasks.list.v1',
    report: { type: 'object', required: ['items', 'open', 'total'], properties: {
      items: { type: 'array', maxItems: 40, items: task },
      open: { type: 'integer', minimum: 0, maximum: 200 }, total: { type: 'integer', minimum: 0, maximum: 200 },
    } },
    actions: { setDone: { args: { type: 'object', required: ['item', 'done'], properties: { item: { type: 'string', maxLength: 64 }, done: { type: 'boolean' } } } } },
  },
} as unknown as WidgetRegistry

const palette = { onTick: { light: '#ffffff', dark: '#131417' }, amber: { light: '#c98200', dark: '#ffbd4a' } }
const list = input('tasks', 'tasks.list.v1')
const tomorrow = input('tomorrow', 'tasks.list.v1', true)
type Fields = Readonly<Record<string, WidgetRef>>

/** A tick: the ring stays, the disc grows into it, and the check is drawn like a pen stroke. */
const tick = (on: WidgetRef, size: number, color: WidgetRef) => modify(scene([24, 24], [
  group([arc([12, 12], 10.6, 0, 360, 'accent', 1.5)], { opacity: 0.75 }),
  glide(circle([12, 12], select(on, 11.4, 0), 'accent')),
  pen(path([['M', 7, 12.6], ['L', 10.4, 15.9], ['L', 17.2, 8.8]], { stroke: 2.2, paint: 'onTick', cap: 'round', join: 'round', trim: [0, select(on, 1, 0)] })),
], { equivalent: 'Tick' }), tone(color, { tinted: 'keep' }), frame({ width: size, height: size }))

/**
 * The handwritten line: one loose curve over each line of the words. The first line of text is crossed out first, then
 * the next, so the pen seems to move on.
 */
const crossedOut = (on: WidgetRef, weight: number) => over(scene('fill', [
  pen(path([
    ['M', 1, mul(sceneSize.height, 0.6)],
    ['C', mul(sceneSize.width, 0.2), mul(sceneSize.height, 0.44), mul(sceneSize.width, 0.34), mul(sceneSize.height, 0.68), mul(sceneSize.width, 0.55), mul(sceneSize.height, 0.53)],
    ['C', mul(sceneSize.width, 0.72), mul(sceneSize.height, 0.41), mul(sceneSize.width, 0.86), mul(sceneSize.height, 0.6), sub(sceneSize.width, 1), mul(sceneSize.height, 0.49)],
  ], { stroke: weight, paint: 'accent', cap: 'round', trim: [0, clamp(sub(mul(select(on, 1, 0), sceneLine.count), sceneLine.index), 0, 1)] })),
], { equivalent: 'Crossed out' }), { each: 'line', inset: -4 })

const serif = (field: Parameters<typeof text>[0], size: number, weight: number, extra: object = {}) =>
  text(field, 'body', { family: 'serif', size, weight, numerals: 'proportional', leading: 'tight', ...extra })

/** The words, quiet once done. */
const words = (item: Fields, on: WidgetRef, size: number, lines = 1, weight = 0.09) => modify(stack({ axis: 'vertical', gap: 0 },
  when(serif(item.title!, size, 390, { lines, leading: 'normal' }), { field: on, equals: false }),
  when(level(serif(item.title!, size, 390, { lines, leading: 'normal' }), 'tertiary'), { field: on, equals: true }),
), crossedOut(on, size * weight), tone(item.color!, { tinted: 'keep' }))

const check = (item: Fields, draw: (on: WidgetRef) => WidgetNode) => toggle(item.done!, list.action('setDone'), {
  arg: 'done', args: { item: item.id! }, label: 'Done', plain: true, policy: { send: 'release', feedback: 'optimistic' }, style: state => draw(state.value),
})
const due = (item: Fields, size = 11) => when(value(item.dueAt!, { level: 'secondary', format: 'time', typography: { family: 'mono', size } }), { field: item.dueAt!, present: true })

/** One task on a line, the whole of it the target. */
const line1 = (size: number, box: number, inset: number, gap: number, time = true) => (item: Fields) => column(rule(),
  check(item, on => modify(stack({ axis: 'horizontal', align: 'center', gap, fill: true },
    tick(on, box, item.color!),
    modify(stack({ axis: 'horizontal', justify: 'start' }, words(item, on, size)), frame({ width: 'fill' })),
    ...(time ? [due(item, Math.max(11, Math.round(size * 0.62)))] : []),
  ), padding({ horizontal: 0, vertical: inset }))))

const open = (item: Fields) => [{ field: item.done!, equals: false }]
const tasks = (options: { limit: number; row: (item: Fields) => WidgetNode; empty: WidgetNode; remainder?: false }) => fitList(list.field('items'), {
  limit: options.limit, key: item => item.id!, filter: open, linger: 2, row: options.row, empty: options.empty, ...(options.remainder === false ? { remainder: false as const } : {}),
})

/** The flourish under "All done". It comes after the tile was drawn, so it draws itself. */
const flourish = (width: number) => modify(scene([170, 20], [
  pen(path([['M', 3, 9], ['C', 40, 2, 78, 3, 108, 7], ['C', 134, 10, 156, 8, 167, 4], ['C', 134, 9, 82, 11, 52, 17]], { stroke: 2.6, paint: 'amber', cap: 'round', join: 'round' })),
], { equivalent: 'All done' }), frame({ width, height: width * 20 / 170 }))
const allDone = (size: number) => stack({ axis: 'vertical', align: 'center', justify: 'center', gap: size * 0.12 },
  serif('All done', size, 300, { italic: true, tracking: 'tight' }), flourish(size * 3.6))

const left = (size: number) => stack({ axis: 'horizontal', align: 'baseline', gap: size * 0.3 },
  value(list.field('open'), { level: 'secondary', typography: { family: 'serif', size, weight: 320 } }), level(serif('left', size, 320), 'secondary'))
const day = (size: number) => serif(clock.weekdayLong, size, 300, { italic: true, tracking: 'tight', lines: 1 })

export const handwritten = widget('haku.todo-line', '0.1.0', 'To-do, handwritten', [list], {
  '4x4': { root: stack({ axis: 'vertical', align: 'stretch', gap: 12, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, day(36), left(15)),
    tasks({ limit: 12, row: line1(16.5, 19, 6.5, 11), empty: allDone(46) })) },
  '4x2': { root: stack({ axis: 'horizontal', gap: 18, fill: true },
    stack({ axis: 'vertical', justify: 'between' }, value(list.field('open'), { typography: { family: 'serif', size: 76, weight: 300, trim: 'cap', numerals: 'proportional' } }), level(serif('left today', 14, 320), 'secondary')),
    tasks({ limit: 6, row: line1(15.5, 18, 5, 10, false), empty: allDone(34) })) },
  '2x2': { root: stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true }, day(24),
    fitList(list.field('items'), { limit: 1, key: item => item.id!, filter: open, linger: 2, remainder: false, empty: allDone(28),
      row: item => check(item, on => stack({ axis: 'vertical', align: 'start', gap: 4 }, due(item), words(item, on, 18, 3))) })) },
}, {}, palette)

/** A pill that fills from its start as it is ticked. */
const pill = (size: number, inset: { horizontal: number; vertical: number }) => (item: Fields) => check(item, on => modify(
  stack({ axis: 'horizontal', gap: 0 },
    when(text(item.title!, 'body', { family: 'rounded', size, weight: 500, lines: 1 }), { field: on, equals: false }),
    when(paint(text(item.title!, 'body', { family: 'rounded', size, weight: 500, lines: 1 }), 'onTick'), { field: on, equals: true })),
  padding(inset),
  over(scene('fill', [
    group([rect(0, 0, sceneSize.width, sceneSize.height, 'accent', div(sceneSize.height, 2))], { opacity: 0.2 }),
    group([glide(circle([0, div(sceneSize.height, 2)], mul(sceneSize.width, select(on, 1.06, 0)), 'accent'))], { clip: 'pill' }),
  ], { equivalent: 'Pill', clips: { pill: { type: 'rect', x: 0, y: 0, width: sceneSize.width, height: sceneSize.height, radius: div(sceneSize.height, 2) } } }), { behind: true }),
  tone(item.color!, { tinted: 'keep' })))

/** How much of the list is done. */
const bar = modify(scene('fill', [
  group([rect(0, 0, sceneSize.width, sceneSize.height, 'accent', div(sceneSize.height, 2))], { opacity: 0.2 }),
  glide(rect(0, 0, mul(sceneSize.width, div(sub(list.field('total'), list.field('open')), select(compare('gt', list.field('total'), 0), list.field('total'), 1))), sceneSize.height, 'accent', div(sceneSize.height, 2))),
], { equivalent: list.field('open') }), tone(5, { tinted: 'keep' }), frame({ width: 'fill', height: 5 }))
const basket = (size: number) => stack({ axis: 'vertical', align: 'center', justify: 'center' }, text('All in the basket', 'body', { family: 'rounded', size, weight: 500 }))
const shopping = (size: number, inset: { horizontal: number; vertical: number }, gap: number, limit: number) => ({ root: stack({ axis: 'vertical', align: 'stretch', gap: 10, fill: true },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between' }, text('Shopping', 'body', { size: 16, weight: 500 }),
    value(list.field('open'), { level: 'secondary', unit: 'left', typography: { family: 'mono', size: 11 } })),
  fitList(list.field('items'), { limit, key: item => item.id!, filter: open, linger: 2, flow: 'wrap', gap, row: pill(size, inset), empty: basket(size * 1.6) }),
  bar) })
export const pills = widget('haku.todo-pills', '0.1.0', 'Shopping pills', [list], {
  '4x4': shopping(15, { horizontal: 14, vertical: 8 }, 7, 40),
  '4x2': shopping(13.5, { horizontal: 12, vertical: 6 }, 6, 40),
}, {}, palette)

const later = fitList(tomorrow.field('items'), { limit: 3, key: item => item.id!, row: item => level(serif(item.title!, 20, 330, { leading: 'relaxed', lines: 1 }), 'secondary') })
export const page = widget('haku.todo-page', '0.1.0', 'To-do page', [list, tomorrow], {
  page: { padding: { vertical: 52, start: 64, end: 64 }, root: stack({ axis: 'horizontal', gap: 60, fill: true },
    modify(stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
      stack({ axis: 'vertical', gap: 14 }, day(112), left(30)),
      stack({ axis: 'vertical', align: 'stretch', gap: 6 }, serif('Tomorrow', 20, 600), modify(stack({ axis: 'vertical', align: 'stretch' }, later), frame({ width: 'fill', height: 84 })))), frame({ width: 480, height: 'fill' })),
    modify(stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, tasks({ limit: 12, row: line1(29, 32, 19, 20), empty: allDone(76) })), frame({ width: 'fill', height: 'fill' }))) },
}, {}, palette)

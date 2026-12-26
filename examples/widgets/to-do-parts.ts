import {
  arc, choiceSetting, circle, clamp, clock, column, fitList, frame, glide, group, input, layoutPriority, level, modify, mul, over, padding, paint, path, pen, repeatList, rule, scene, sceneLine,
  sceneSize, select, setting, stack, sub, text, textSetting, toggle, toggleSetting, tone, value, when,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'

// Shared by the to-do widgets (HAK-737). A task is crossed out as with a pen, stays a moment in case the tap was a
// mistake, and then the others close up. All of it is drawn here, from the SDK's strokes.

/** Several lists read as one, what is due first at the top. Each task keeps its list's colour. */
export const lists = input('lists', 'tasks.list.v1', { multiple: { max: 8, combine: { items: { by: ['due'] }, open: 'sum' } } })
export const allTasks = lists.all('items')
export type Task = Readonly<Record<string, WidgetRef>>

export const palette = { ink: { light: '#101214', dark: '#fafafc' }, onTick: { light: '#ffffff', dark: '#131417' }, warm: { light: '#c98200', dark: '#ffbd4a' } }
export const settings = {
  label: textSetting('Name', '', { maxLength: 40 }),
  show: choiceSetting('Show', 1, [{ value: 1, label: 'Today' }, { value: 7, label: 'Next 7 days' }, { value: 0, label: 'Everything' }]),
  finished: toggleSetting('Finished tasks', false),
}
const show = setting(settings, 'show')
export const named: WidgetPredicate = { field: setting(settings, 'label'), equals: '', not: true }
export const unnamed: WidgetPredicate = { field: setting(settings, 'label'), equals: '' }
export const onlyToday: WidgetPredicate = { field: show, equals: 1 }

const undone = (task: Task): WidgetPredicate => ({ field: task.done!, equals: false })
const wanted = (task: Task): WidgetPredicate => ({ field: task.due!, days: show })
const shown = (task: Task): WidgetPredicate[] => [{ any: [undone(task), { field: setting(settings, 'finished'), equals: true }] }, wanted(task)]

export const serif = (words: Parameters<typeof text>[0], size: number, weight: number, extra: object = {}) =>
  text(words, 'body', { family: 'serif', size, weight, numerals: 'proportional', leading: 'tight', ...extra })

/** The ring stays, a disc grows into it, and the check is drawn as a pen would. */
const tick = (on: WidgetRef, size: number, color: WidgetRef) => modify(scene([24, 24], [
  group([arc([12, 12], 10.6, 0, 360, 'accent', 1.5)], { opacity: 0.75 }),
  glide(circle([12, 12], select(on, 11.4, 0), 'accent')),
  pen(path([['M', 7, 12.6], ['L', 10.4, 15.9], ['L', 17.2, 8.8]], { stroke: 2.2, paint: 'onTick', cap: 'round', join: 'round', trim: [0, select(on, 1, 0)] })),
], { equivalent: 'Tick' }), tone(color, { tinted: 'keep' }), frame({ width: size, height: size }))

/** One loose curve over each line of the words. The first line is crossed out first, then the next, as a pen moves on. */
const crossedOut = (on: WidgetRef, weight: number) => over(scene('fill', [
  pen(path([
    ['M', 1, mul(sceneSize.height, 0.6)],
    ['C', mul(sceneSize.width, 0.2), mul(sceneSize.height, 0.44), mul(sceneSize.width, 0.34), mul(sceneSize.height, 0.68), mul(sceneSize.width, 0.55), mul(sceneSize.height, 0.53)],
    ['C', mul(sceneSize.width, 0.72), mul(sceneSize.height, 0.41), mul(sceneSize.width, 0.86), mul(sceneSize.height, 0.6), sub(sceneSize.width, 1), mul(sceneSize.height, 0.49)],
  ], { stroke: weight, paint: 'accent', cap: 'round', trim: [0, clamp(sub(mul(select(on, 1, 0), sceneLine.count), sceneLine.index), 0, 1)] })),
], { equivalent: 'Crossed out' }), { each: 'line', inset: -4 })

/** A task's name, crossed out and quiet once it is done. */
export const name = (task: Task, on: WidgetRef, size: number, lines = 1) => {
  const words = serif(task.title!, size, 390, { lines, leading: 'normal' })
  return modify(stack({ axis: 'vertical', gap: 0 }, when(words, { field: on, equals: false }), when(level(words, 'tertiary'), { field: on, equals: true })),
    crossedOut(on, size * 0.09), tone(task['entry.color']!, { tinted: 'keep' }))
}

/** The whole of what `draw` returns is the switch. */
export const check = (task: Task, draw: (on: WidgetRef) => WidgetNode) => toggle(task.done!, lists.action('setDone'), {
  arg: 'done', args: { item: task.id! }, label: 'Done', plain: true, policy: { send: 'release', feedback: 'optimistic' }, style: state => draw(state.value),
})

/** When a task is due: its time today, its day later on, and in a warm colour the day it should have been done. */
export const due = (task: Task, size: number): WidgetNode[] => {
  const mono = { family: 'mono', size } as const
  const late: WidgetPredicate = { field: task.due!, before: clock.today }
  const byToday = { field: task.due!, days: 1 }
  return [
    when(paint(value(task.due!, { format: 'relativeDay', typography: mono }), 'warm'), late),
    when(value(task.due!, { level: 'secondary', format: 'time', typography: mono }), { field: task.timed!, equals: true }, byToday, { ...late, not: true }),
    when(value(task.due!, { level: 'secondary', format: 'relativeDay', typography: mono }), { ...byToday, not: true }),
  ]
}

type Line = { size: number; box: number; inset: number; gap: number; due?: false }
/** A task on one line, under a hairline. */
export const line = ({ size, box, inset, gap, ...options }: Line) => (task: Task) => column(rule(), check(task, on => modify(
  stack({ axis: 'horizontal', align: 'center', gap, fill: true }, tick(on, box, task['entry.color']!),
    modify(stack({ axis: 'horizontal', justify: 'start' }, name(task, on, size)), frame({ width: 'fill' })),
    ...(options.due === false ? [] : [modify(stack({ axis: 'horizontal', gap: 0 }, ...due(task, Math.max(11, Math.round(size * 0.62)))), layoutPriority(1))])),
  padding({ horizontal: 0, vertical: inset }))))

/** The tasks as many as fit, and "3 more" for the rest. */
export const tasks = (options: { limit: number; row: (task: Task) => WidgetNode; empty: WidgetNode; more?: number | false; flow?: { gap: number }; filter?: (task: Task) => WidgetPredicate[] }) =>
  fitList(allTasks, {
    limit: options.limit, key: task => task.id!, filter: task => (options.filter ?? shown)(task), linger: 2, row: options.row, empty: options.empty,
    ...(options.flow ? { flow: 'wrap' as const, gap: options.flow.gap } : {}),
    remainder: options.more === false ? false : rest => level(text(rest.text, 'label', { size: options.more ?? 12, numerals: 'proportional' }), 'secondary'),
  })
export const openOnly = (task: Task) => [undone(task)]

/** How many of the tasks shown are left to do. */
export const left = (draw: (count: WidgetRef) => WidgetNode, count: (task: Task) => WidgetPredicate[] = task => [undone(task), wanted(task)]) =>
  repeatList(allTasks, { limit: 1, count, item: (_, list) => draw(list.count) })

/** The flourish under "All done". It comes after the tile was drawn, so it draws itself. */
const flourish = (width: number) => modify(scene([170, 20], [
  pen(path([['M', 3, 9], ['C', 40, 2, 78, 3, 108, 7], ['C', 134, 10, 156, 8, 167, 4], ['C', 134, 9, 82, 11, 52, 17]], { stroke: 2.6, paint: 'warm', cap: 'round', join: 'round' })),
], { equivalent: 'All done' }), frame({ width, height: width * 20 / 170 }))
export const allDone = (size: number) => stack({ axis: 'vertical', align: 'center', justify: 'center', gap: size * 0.12 },
  serif('All done', size, 300, { italic: true, tracking: 'tight' }), flourish(size * 3.6))

/** What is due tomorrow, while the list itself ends today. */
export const tomorrow = (limit: number, heading: WidgetNode, draw: (task: Task) => WidgetNode) => when(repeatList(allTasks, {
  limit, leading: heading, item: draw,
  filter: task => [undone(task), { field: task.due!, present: true }, { field: task.due!, days: 2 }, { field: task.due!, days: 1, not: true }],
}), onlyToday)

const at = (day: string, time?: string) => time ? { due: `${day}T${time}:00+08:00`, timed: true } : { due: day, timed: false }
/** Two made-up lists for the previews (doc 30), on Saturday 12 December 2026. */
export const sampleLists = { entries: [
  { entry: { key: 'home', name: 'Home', color: 'amber', index: 0, availability: 'ready' }, open: 5, items: [
    { id: 'h1', title: 'Water the balcony plants', done: false, ...at('2026-12-12') },
    { id: 'h2', title: 'Pick up the parcel', done: false, due: null },
    { id: 'h3', title: 'Take out the recycling', done: false, ...at('2026-12-12', '20:00') },
    { id: 'h4', title: 'Renew the library books', done: false, ...at('2026-12-13') },
    { id: 'h5', title: 'Book the ferry', done: false, ...at('2026-12-11') },
  ] },
  { entry: { key: 'work', name: 'Work', color: 'blue', index: 1, availability: 'ready' }, open: 3, items: [
    { id: 'w1', title: 'Call the dentist about moving the Thursday appointment', done: false, ...at('2026-12-12', '10:30') },
    { id: 'w2', title: 'Send Priya the slides', done: false, ...at('2026-12-12', '14:00') },
    { id: 'w3', title: 'Dinner with Sam and Lin', done: false, ...at('2026-12-13', '19:00') },
  ] },
] }

import { alternatives, fixedSize, icon, layoutPriority, level, modify, slot, slotDeclaration, stack, text, when, type WidgetNode } from 'haku-sdk/widgets'

// How the built-in pages draw their places for complications (HAK-692, HAK-694). A stack of empty places is left out, so
// a page without complications looks as it does without places.

const names = ['first', 'second', 'third', 'fourth'] as const
/** Declares a page's places: any one-line complication, or none. */
export const places = (count: 2 | 3 | 4) => Object.fromEntries(names.slice(0, count).map(name => [name, slotDeclaration(['inline', 'text'], { lines: 1 })]))

// Short of room, a row tries each arrangement in turn: everything whole, then smaller or without the names, then with
// the readings cut short. A page without a row of its own cuts the names first, then the readings.

type Room = 'names' | 'readings' | 'short'

/** A complication as one quiet line, its icon, name and reading in one size: "Sunset 19:00". `strong` is for a photo. */
const complicationLine = (name: string, size: number, strong: boolean, room?: Room) => slot(name, item => {
  const quiet = (node: WidgetNode) => strong ? node : level(node, 'secondary')
  const words = { size, weight: 500, lines: 1 } as const
  const whole = room === 'names' || room === 'readings'
  const label = when(modify(quiet(text(item.label, 'body', words)), room === 'names' ? fixedSize() : layoutPriority(-2)),
    // Without its data a complication's text is its short name already.
    { field: item.label, present: true }, { field: item.unavailable, equals: false })
  return stack({ axis: 'horizontal', align: 'center', gap: Math.round(size * 0.45) }, quiet(icon(item.icon, undefined, Math.round(size * 1.25))),
    stack({ axis: 'horizontal', gap: Math.round(size * 0.3) }, ...(room === undefined || room === 'names' ? [label] : []),
      modify(quiet(text(item.text, 'body', words)), whole ? fixedSize() : layoutPriority(-1))))
})
export const complicationLines = (count: 2 | 3 | 4, size: number, strong = false) =>
  names.slice(0, count).map(name => complicationLine(name, size, strong))
type Arrange = Parameters<typeof stack>[0]
/** The lines in one of a row's arrangements, for a page that sets more than the row by the room there is. */
export const complicationLinesIn = (room: Room, count: 2 | 3 | 4, size: number, arrange: Arrange, strong = false) =>
  stack(arrange, ...names.slice(0, count).map(name => complicationLine(name, size, strong, room)))
const lines = (count: 2 | 3 | 4, size: number, strong: boolean, arrange: Arrange) =>
  alternatives(...(['names', 'readings', 'short'] as const).map(room => complicationLinesIn(room, count, size, arrange, strong)))
/** The lines side by side: with their names when they all fit, as icons and readings when they don't. */
export const complicationRow = (count: 2 | 3 | 4, size: number, look: { justify?: 'between' | 'start'; gap?: number; strong?: boolean } = {}) =>
  lines(count, size, look.strong ?? false, { axis: 'horizontal', align: 'center', justify: look.justify ?? 'start', gap: look.gap ?? 22 })
/** The same, one line under another. */
export const complicationColumn = (count: 2 | 3 | 4, size: number, align: 'start' | 'end', gap: number) =>
  lines(count, size, false, { axis: 'vertical', align, gap })

/** A complication as a reading under its icon and name. */
const complicationDial = (name: string, align: 'start' | 'center', size: number, room: Room) => slot(name, item => {
  const reading = (value: typeof item.text | string) => {
    const words = text(value, 'body', { size, weight: 500, lines: 1, numerals: 'proportional' })
    return room === 'short' ? words : modify(words, fixedSize())
  }
  return stack({ axis: 'vertical', align, gap: 3 },
    stack({ axis: 'horizontal', align: 'center', gap: 5 }, level(icon(item.icon, undefined, 17), 'secondary'),
      when(modify(level(text(item.label, 'body', { size: 15, weight: 500, lines: 1 }), 'secondary'),
        room === 'names' ? fixedSize() : layoutPriority(-1)), { field: item.label, present: true })),
    when(reading(item.text), { field: item.unavailable, equals: false }), when(reading('—'), { field: item.unavailable, equals: true }))
})
/** A row of dials: spread across the page, or together in its middle or at its start. Closer and smaller short of room. */
export const complicationDials = (count: 3 | 4, look: { justify: 'between' | 'center' | 'start'; gap: number; size?: number }) => {
  const size = look.size ?? 30, close = Math.min(look.gap, 24)
  const steps: [size: number, gap: number, room: Room][] = [[size, look.gap, 'names'], [size, close, 'readings'],
    [Math.round(size * 0.8), close, 'readings'], [Math.round(size * 0.6), 12, 'readings'], [Math.round(size * 0.6), 12, 'short']]
  return alternatives(...steps.map(([size, gap, room]) => stack({ axis: 'horizontal', align: 'start', justify: look.justify, gap },
    ...names.slice(0, count).map(name => complicationDial(name, look.justify === 'center' ? 'center' : 'start', size, room)))))
}

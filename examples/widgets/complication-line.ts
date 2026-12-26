import { icon, layoutPriority, level, modify, slot, slotDeclaration, stack, text, when, type WidgetNode } from 'haku-sdk/widgets'

// How the built-in pages draw their places for complications (HAK-692, HAK-694). A stack of empty places is left out, so
// a page without complications looks as it does without places.

const names = ['first', 'second', 'third', 'fourth'] as const
/** Declares a page's places: any one-line complication, or none. */
export const places = (count: 2 | 3 | 4) => Object.fromEntries(names.slice(0, count).map(name => [name, slotDeclaration(['inline', 'text'], { lines: 1 })]))

// Short of room, a name gives way before its reading, and both before the page's own words.

/** A complication as one quiet line, its icon, name and reading in one size: "Sunset 19:00". `strong` is for a photo. */
export const complicationLine = (name: string, size: number, strong = false) => slot(name, item => {
  const quiet = (node: WidgetNode) => strong ? node : level(node, 'secondary')
  const words = { size, weight: 500, lines: 1 } as const
  return stack({ axis: 'horizontal', align: 'center', gap: Math.round(size * 0.45) }, quiet(icon(item.icon, undefined, Math.round(size * 1.25))),
    stack({ axis: 'horizontal', gap: Math.round(size * 0.3) },
      // Without its data a complication's text is its short name already.
      when(modify(quiet(text(item.label, 'body', words)), layoutPriority(-2)), { field: item.label, present: true }, { field: item.unavailable, equals: false }),
      modify(quiet(text(item.text, 'body', words)), layoutPriority(-1))))
})
export const complicationLines = (count: 2 | 3 | 4, size: number, strong = false) => names.slice(0, count).map(name => complicationLine(name, size, strong))

/** A complication as a reading under its icon and name. */
const complicationDial = (name: string, k: number, align: 'start' | 'center', size: number) => slot(name, item => {
  const reading = { size: Math.round(size * k), weight: 500, lines: 1, numerals: 'proportional' } as const
  return stack({ axis: 'vertical', align, gap: Math.round(3 * k) },
    stack({ axis: 'horizontal', align: 'center', gap: Math.round(5 * k) }, level(icon(item.icon, undefined, Math.round(17 * k)), 'secondary'),
      when(modify(level(text(item.label, 'body', { size: Math.round(15 * k), weight: 500, lines: 1 }), 'secondary'), layoutPriority(-1)), { field: item.label, present: true })),
    when(text(item.text, 'body', reading), { field: item.unavailable, equals: false }), when(text('—', 'body', reading), { field: item.unavailable, equals: true }))
})
/** A row of dials: spread across the page, or together in its middle or at its start. */
export const complicationDials = (count: 3 | 4, k: number, look: { justify: 'between' | 'center' | 'start'; gap: number; size?: number }) =>
  stack({ axis: 'horizontal', align: 'start', justify: look.justify, gap: Math.round(look.gap * k) },
    ...names.slice(0, count).map(name => complicationDial(name, k, look.justify === 'center' ? 'center' : 'start', look.size ?? 30)))

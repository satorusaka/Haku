import { icon, level, slot, stack, text } from 'haku-sdk/widgets'

/** A complication as one quiet line, its icon and text in one size: how the built-in pages draw theirs. */
export const complicationLine = (name: string, size: number) => slot(name, item => stack({ axis: 'horizontal', align: 'center', gap: Math.round(size * 0.45) },
  level(icon(item.icon, undefined, Math.round(size * 1.25)), 'secondary'), level(text(item.text, 'body', { size, weight: 500, lines: 1 }), 'secondary')))

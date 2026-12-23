import { input, level, preview, setting, stack, text, textSetting, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { between, col, count, glyphOf, hakuPalette, heading, is, itemLine, lines, onBaseline, quiet, row, stateOf, strong, tinted, troubleFirst } from './haku-parts.ts'
import { moment } from './samples.ts'

type Words = { title: string; icon: 'hub' | 'tv_displays'; good: string; bad: string; allGood: string; none: string }
type Sample = { icon: string; name: string; detail: string; state: 'ok' | 'warn' | 'down'; word: string; since: string | null }

/** Integrations and Displays (HAK-607): how many work, and each one with its trouble first. */
export function healthWidget(key: string, capability: string, words: Words, items: Sample[]) {
  const health = input('health', capability)
  const settings = { label: textSetting('Name', words.title) }
  const field = (name: string) => health.field(name)
  const some: WidgetPredicate = { field: field('total'), above: 0 }, trouble: WidgetPredicate = { field: field('down'), above: 0 }
  const fine: WidgetPredicate[] = [is(field('down'), 0), some]
  const counts = [
    when(row(4, count(field('down'), { size: 12, paint: 'bad' }), tinted(words.bad, 'bad')), trouble),
    when(quiet(words.allGood), ...fine),
  ]
  const empty = when(col(0, 'center', quiet(words.none, 13, 'secondary')), is(field('total'), 0))
  const listed = (air: number, draw: Parameters<typeof troubleFirst>[2]): WidgetNode[] => [when(troubleFirst(field('items'), air, draw), some), empty]
  const base = widget(key, '1.0.0', words.title, [health], {
    '2x2': col(4, 'between', heading(words.icon, setting(settings, 'label')),
      lines(0, onBaseline(4, count(field('ready'), { size: 36, weight: 'light' }), level(text('/', 'body', { size: 16 }), 'tertiary'), count(field('total'), { size: 16, weight: 'regular', level: 'tertiary' })),
        quiet(words.good, 12, 'secondary')),
      stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 0 }, counts[0]!, when(quiet('No problems'), ...fine), when(quiet(words.none), is(field('total'), 0)))),
    '4x2': col(6, 'start', heading(words.icon, setting(settings, 'label'), ...counts), ...listed(4, itemLine)),
    '4x4': col(8, 'start', heading(words.icon, setting(settings, 'label'), ...counts),
      ...listed(6, item => between(8, row(11, ...glyphOf(item, 20), lines(0, strong(item.name!), quiet(item.detail!))), stateOf(item)))),
  }, settings, hakuPalette)
  const down = items.filter(item => item.state !== 'ok').length
  return preview(base, { ...moment, settings: { label: words.title }, reports: { health: { ready: items.length - down, total: items.length, down, items } } })
}

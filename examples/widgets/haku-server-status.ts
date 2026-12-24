import { capsule, icon, input, level, paint, preview, stack, text, textSetting, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { between, col, count, hakuPalette, is, itemLine, lines, listOf, onBaseline, quiet, row, strong } from './haku-parts.ts'
import { moment } from './samples.ts'

// Haku status (HAK-607): whether everything in Haku works, as haku.status.v1. With trouble the 4×2 names it; without, it
// counts what works. A waiting update is counted and isn't trouble.
const status = input('status', 'haku.status.v1')
const field = (name: string) => status.field(name)
const mark = (size: number) => [
  when(paint(icon('check_circle', 'All good', size), 'good'), is(field('ok'), true)),
  when(paint(icon('error', 'Problems', size), 'bad'), is(field('ok'), false)),
]
const outOf = (ready: string, total: string | undefined, size: number, small: number, weight: 'light' | 'medium') => onBaseline(3, count(field(ready), { size, weight }),
  ...total ? [level(text('/', 'body', { size: small }), 'tertiary'), count(field(total), { size: small, weight: 'regular', level: 'tertiary' })] : [])
const line = (label: string, ready: string, total?: string) => between(8, quiet(label, 12, 'secondary'), outOf(ready, total, 12, 12, 'medium'))
const stat = (label: string, ready: string, total?: string): WidgetNode => lines(0, outOf(ready, total, 28, 13, 'light'), quiet(label, 12, 'secondary'))

const base = widget('demo.haku-server-status', '1.0.0', 'Haku status', [status], {
  '1x1': stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 0, fill: true }, ...mark(32)),
  '2x1': capsule(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true }, ...mark(28),
    lines(0, strong(field('headline'), 14), quiet(field('detail'), 12, 'secondary')))),
  '2x2': col(6, 'between', row(8, ...mark(20), strong(field('headline'), 14)),
    col(5, 'end', line('Integrations', 'ready', 'integrations'), line('Displays', 'online', 'displays'), line('Updates', 'updates'))),
  '4x2': col(6, 'between', between(8, row(8, ...mark(20), strong(field('headline'), 14)), row(4, quiet('Haku'), quiet(field('version'), 12, 'secondary'))),
    when(listOf(field('items'), { limit: 6, air: 4, one: 'more', many: 'more' }, itemLine), is(field('ok'), false)),
    when(stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stat('Integrations', 'ready', 'integrations'), stat('Displays online', 'online', 'displays'), stat('Updates', 'updates')), is(field('ok'), true))),
}, { label: textSetting('Name', 'Haku status') }, hakuPalette)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Haku status' }, reports: { status: {
  ok: true, trouble: 0, headline: 'All good', detail: 'Haku 0.2.0', ready: 6, integrations: 6, online: 4, displays: 4, updates: 1, version: '0.2.0', items: [],
} } })

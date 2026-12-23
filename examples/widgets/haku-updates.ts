import { capsule, icon, input, level, paint, preview, setting, stack, text, textSetting, when, widget } from 'haku-sdk/widgets'
import type { WidgetPredicate } from 'haku-sdk/widgets'
import { ago, between, col, count, hakuPalette, heading, is, lines, listOf, quiet, row, strong, tinted } from './haku-parts.ts'
import type { Item } from './haku-parts.ts'
import { moment } from './samples.ts'

// Updates (HAK-607): Haku's own version, and what has a newer one, as haku.updates.v1. It only tells; updating happens
// on the server for Haku and in Studio for extensions.
const updates = input('updates', 'haku.updates.v1')
const settings = { label: textSetting('Name', 'Updates') }
const field = (name: string) => updates.field(name)
const some = is(field('fresh'), false), none = is(field('fresh'), true)
const looked: WidgetPredicate = { field: field('checked'), present: true }
const version = row(4, quiet('Haku', 12), quiet(field('version'), 12, 'secondary'))
const checked = when(row(4, quiet('Checked'), ago(field('checked')), quiet('ago')), looked)
const versions = (item: Item) => row(5, quiet(item.from!), quiet('→'), text(item.to!, 'body', { size: 12, weight: 'medium', lines: 1 }))
const nothing = when(col(3, 'center', strong(field('headline'), 16), checked), none)
const plural = { one: 'update', many: 'updates' }

const base = widget('demo.haku-updates', '1.0.0', 'Updates', [updates], {
  '2x1': capsule(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
    when(paint(icon('deployed_code_update', undefined, 26), 'accent'), some), when(level(icon('deployed_code', undefined, 26), 'secondary'), none),
    lines(0, strong(field('headline'), 14), row(4, quiet('Haku', 12, 'secondary'), quiet(field('version'), 12, 'secondary'))))),
  '2x2': col(4, 'between', heading('deployed_code_update', 'Haku'), text(field('version'), 'body', { size: 32, weight: 'light', lines: 1 }),
    lines(1, when(tinted(field('note'), 'accent', 'medium'), is(field('haku'), true)), when(quiet(field('note'), 12, 'secondary'), is(field('haku'), false)),
      when(row(4, count(field('count'), { size: 12, weight: 'regular', level: 'tertiary' }), quiet('to update')), some), when(checked, none))),
  '4x2': col(6, 'start', heading('deployed_code_update', setting(settings, 'label'), version),
    when(listOf(field('items'), { limit: 6, air: 4, ...plural }, item => between(8, row(9, level(icon(item.icon!, undefined, 18), 'secondary'), strong(item.name!)), versions(item))), some), nothing),
  '4x4': col(8, 'start', heading('deployed_code_update', setting(settings, 'label'), version),
    when(listOf(field('items'), { limit: 10, air: 6, ...plural },
      item => between(8, row(11, level(icon(item.icon!, undefined, 20), 'secondary'), lines(0, strong(item.name!), quiet(item.note!))), versions(item))), some), nothing),
}, settings, hakuPalette)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Updates' }, reports: { updates: {
  version: '0.1.0', latest: '0.2.0', haku: true, fresh: false, count: 3, checked: '2026-12-11T23:09:30Z', headline: '3 updates', note: '0.2.0 is ready',
  items: [
    { icon: 'deployed_code_update', name: 'Haku', from: '0.1.0', to: '0.2.0', note: 'Back up first' },
    { icon: 'dns', name: 'Beszel', from: '1.0.0', to: '1.0.1', note: 'Installs by itself' },
    { icon: 'directions_bus', name: 'SG Bus Arrivals', from: '2.5.0', to: '2.6.0', note: 'Waiting for you' },
  ],
} } })

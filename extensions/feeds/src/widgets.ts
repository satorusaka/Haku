import {
  add, artwork, capsule, clip, fitList, frame, group, icon, image, input, layoutPriority, level, marquee, modify, mul, padding, preview, rect, repeat, repeatList, scene, sceneSize, setting,
  stack, text, toggleSetting, value, when, widget,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { headlines as capability } from './capability.ts'

type Fields = Readonly<Record<string, WidgetRef>>
const feed = input('feed', capability.name)
const latest: Fields = Object.fromEntries(['title', 'source', 'at', 'image'].map(key => [key, feed.field(key)]))
const settings = { pictures: toggleSetting('Pictures', true) }
const palette = { shade: { light: '#000000', dark: '#000000' } }

const column = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...children)
const together = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', gap }, ...children)
const wide = (node: WidgetNode) => modify(node, frame({ width: 'fill' }))
const headline = (content: WidgetRef, size: number, lines: 1 | 2 | 3) => text(content, 'body', { size, weight: 'medium', lines })

/** Who wrote it and how long ago. A long name gives way first, so the time always shows. */
const byline = ({ source, at }: Fields, size = 11, tone: 'secondary' | 'tertiary' = 'tertiary') => stack({ axis: 'horizontal', align: 'baseline', justify: 'start', gap: 6 },
  level(text(source!, 'body', { size, lines: 1 }), tone),
  when(modify(value(at!, { format: 'duration', direction: 'since', style: 'largest', level: tone, typography: { size } }), layoutPriority(1)), { field: at!, present: true }))
const heading = stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 6 },
  level(icon('rss_feed', undefined, 16), 'secondary'), level(text(feed.field('name'), 'body', { size: 13, weight: 'medium', lines: 1 }), 'secondary'))

/** Only the icon: Haku centres it in the picture's own shaded box. */
const blank = level(icon('newspaper', undefined, 20), 'tertiary')
const thumbnail = ({ image: source }: Fields) => when(modify(image(source!, blank), frame({ width: 64, height: 48 }), clip(7)),
  { field: setting(settings, 'pictures'), equals: true }, { field: source!, present: true })
/** Every story, looping slowly when they don't all fit. */
const stories = (air: number, row: (item: Fields) => WidgetNode) => fitList(feed.field('items'), {
  limit: 20, overflow: 'scroll', row: item => modify(column(0, row(item)), padding({ horizontal: 0, vertical: air })),
})

const list = widget('haku.feeds.headlines', '1.0.0', 'Headlines', [feed], {
  // Taller tiles show more stories.
  '2x2..2x8': column(7, heading, repeatList(feed.field('items'), { limit: 12, fit: true, gap: 8, item: item => together(1, headline(item.title!, 13, 2), byline(item)) })),
  '4x2': column(4, heading, stories(4, item => together(2, headline(item.title!, 13, 1), byline(item)))),
  '4x3..4x8': column(6, heading, stories(7, item => stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true },
    wide(together(3, headline(item.title!, 14, 2), byline(item))), thumbnail(item)))),
}, settings)

const pictured: WidgetPredicate = { field: latest.image!, present: true }
/** Darkens the picture under the headline: the tile's own shade alone is too light for three lines over a bright one. */
const steps = 14
const shade = when(scene('fill', [group([repeat(steps, step => group([
  // Each step starts lower than the last and reaches the bottom, so they add up to a fade.
  rect(-24, mul(sceneSize.height, add(0.22, mul(step, 0.045))), add(sceneSize.width, 48), sceneSize.height, 'shade')], { opacity: 0.07 })),
  group([rect(-24, -24, add(sceneSize.width, 48), 60, 'shade')], { opacity: 0.3 })], { blur: 10 })],
{ equivalent: 'Shade' }), pictured)
const story = (size: number, lines: 2 | 3, summary = false) => ({
  ...artwork(stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true }, byline(latest, 12, 'secondary'),
    together(4, headline(latest.title!, size, lines), ...(summary ? [level(text(feed.field('summary'), 'body', { size: 13, lines: 2 }), 'secondary')] : []))),
  { image: latest.image!, fill: 'image', when: [pictured] }),
  backdrop: shade,
})
const top = widget('haku.feeds.top', '1.0.0', 'Top story', [feed], { '2x2': story(16, 3), '4x2': story(20, 2), '4x4': story(24, 3, true) }, {}, palette)

const line = (size: number) => capsule(stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12, fill: true },
  level(icon('rss_feed', undefined, 24), 'secondary'), wide(together(1, marquee(headline(latest.title!, size, 1)), byline(latest, 12)))))
const ticker = widget('haku.feeds.latest', '1.0.0', 'Latest headline', [feed], { '2x1': line(14), '4x1': line(16) })

// Made-up news for the catalog and the loading skeleton.
const now = Date.parse('2026-12-12T10:09:00Z')
const sample = (title: string, source: string, minutes: number, picture: number | null) =>
  ({ title, source, at: new Date(now - minutes * 60_000).toISOString(), image: picture === null ? null : `demo.picture.${picture}` })
const items = [
  sample('Night ferry returns after nine years with a quieter, all-electric boat', 'Harbour Times', 12, 1),
  sample('Small-screen dashboards are having a moment', 'Bytes Weekly', 41, null),
  sample('Astronomers name a ringed planet seen for the first time this autumn', 'The Lantern', 95, 2),
  sample('What a forest smells like, explained', 'Field Notes', 190, 3),
  sample('Old lighthouse opens its doors to overnight guests', 'Harbour Times', 260, 4),
  sample('Kestrels are nesting on city rooftops again', 'Field Notes', 600, 5),
  sample('The case for smaller town libraries', 'Harbour Times', 680, null),
  sample('A pocket radio that runs on candlelight', 'Bytes Weekly', 745, 1),
  sample('Tide pools, and how to visit them kindly', 'The Lantern', 830, 2),
  sample('Bakers bring back a loaf from 1890', 'Harbour Times', 910, 3),
  sample('New map shows every footpath in the valley', 'Field Notes', 1020, 4),
  sample('Why old keyboards sound better', 'Bytes Weekly', 1130, null),
]
const reports = { feed: { name: 'All feeds', ...items[0]!, summary: 'The first crossing left at 11 PM with every cabin booked. Two more sailings a week start in March.', items } }
export const widgets = [list, top, ticker].map(manifest => preview(manifest, { reports }))

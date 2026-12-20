import {
  caption, chart, colorSetting, historyInput, level, plot, preview, repeatList, scene, sceneSize, sceneText, stack, text, textSetting, value, when, widget,
  windowTime, type V3Node,
} from '@haku/sdk/v3'
import { add, clamp, clock, compare, div, group, max, mul, rect, select, sub } from '@haku/sdk/v3'
import { todayLanes } from './chart-samples.ts'
import { moment } from './samples.ts'

// Timeline (P-HAK-18, Chart Widgets E): today's on and off for up to four things, such as a door, an appliance or
// someone home, one lane each from midnight. Earlier spans are muted, a span still going is in full colour, and the rest
// of the day stays empty. Each lane says how many times it opened today, or since when it has been on. A shared row of
// hours ends with a pill on now. One colour for the widget, which the Owner picks; the Owner binds, orders and renames
// the lanes.
const settings = { label: textSetting('Name', 'Timeline'), color: colorSetting('Colour', 'blue') }
const lanes = historyInput('lanes', 'history.state.v1', { window: 'localDay', resolution: 'raw', maxItems: 48 }, { multiple: { max: 4 } })

const words = (expr: Parameters<typeof value>[0] | string, strong = false): V3Node => typeof expr === 'string'
  ? (strong ? text(expr, 'body', { size: 12, weight: 'medium' }) : level(text(expr, 'body', { size: 12 }), 'secondary'))
  : value(expr, { typography: { size: 12, weight: 'medium' }, fallback: '—' })

/** One lane: the entry's name and its short state, then its spans across today. */
const lane = repeatList(lanes.entries!, { limit: 4, axis: 'vertical', gap: 8, item: entry => stack({ axis: 'vertical', align: 'stretch', gap: 5 },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 },
    level(text(entry['entry.name'], 'body', { size: 12 }), 'secondary'),
    // On now: since when. Otherwise how many times it opened today.
    when(stack({ axis: 'horizontal', align: 'baseline', gap: 4 }, words('Since', true),
      value(entry['summary.since'], { format: 'time', typography: { size: 12, weight: 'medium' } })), { field: entry['summary.ongoing'], equals: true }),
    when(words('Once', true), { field: entry['summary.ongoing'], equals: false }, { field: entry['summary.openings'], equals: 1 }),
    when(words('None', true), { field: entry['summary.ongoing'], equals: false }, { field: entry['summary.openings'], equals: 0 }),
    when(stack({ axis: 'horizontal', align: 'baseline', gap: 4 }, words(entry['summary.openings']), words('times', true)),
      { field: entry['summary.ongoing'], equals: false }, { field: entry['summary.openings'], above: 1 }),
  ),
  { ...chart({ sources: { s: { ref: '$item.intervals' } }, scales: { x: windowTime() }, summary: 'transitions' },
    plot.interval('s', { x: 'start', x2: 'end', paint: 'accent', where: { field: 'state', equals: 'open' }, openEnd: 'asOf', emphasis: 'current', cornerRadius: 'capsule' })),
    modifiers: [{ op: 'frame', width: 'fill', height: 8 }] } as V3Node,
) })

// The hours under the lanes: 00, 06, 12 and 18 at their place in the day and now in a pill, drawn from the host clock.
const hourAt = (h: number) => mul(sceneSize.width, h / 24)
const nowAt = mul(sceneSize.width, div(clock.minuteOfDay, 1440))
/** CSS px per layout unit: a fill scene draws in CSS px, so the labels and pill grow with the page zoom. */
const u = sceneSize.unit
const px = (n: number) => mul(n, u)
/** The pill's left edge (or centre, at 0) on now, kept inside the row. */
const pillAt = (offset: number) => add(clamp(nowAt, px(15), add(sceneSize.width, px(-15))), px(offset))
const hours = scene('fill', [
  sceneText([0, px(8)], '00', px(9.5), 'secondary', { anchor: 'start' }),
  // An hour label the pill would cover gives way to it.
  ...[6, 12, 18].map(h => group([sceneText([hourAt(h), px(8)], String(h).padStart(2, '0'), px(9.5), 'secondary', { anchor: 'middle' })],
    { opacity: select(compare('lt', max(sub(hourAt(h), nowAt), sub(nowAt, hourAt(h))), px(28)), 0, 1) })),
  rect(pillAt(-15), px(1), px(30), px(14), 'accent', px(7)),
  sceneText([pillAt(0), px(8)], 'NOW', px(9), 'pillInk', { anchor: 'middle', weight: 'medium' }),
], { equivalent: 'Today' })

const base = widget('haku.timeline', '1.0.0', 'Timeline', [lanes], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    lane,
    { ...hours, modifiers: [{ op: 'frame', width: 'fill', height: 16 }] } as V3Node,
  ),
}, settings, { pillInk: { light: '#ffffff', dark: '#101214' } })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { lanes: todayLanes() } })

import {
  caption, chart, colorSetting, frame, historyInput, modify, setting, level, plot, preview, repeatList, scene, sceneSize, sceneText, stack, text, textSetting, value, when, widget,
  windowTime, type WidgetNode,
} from 'haku-sdk/widgets'
import { add, clamp, clock, compare, div, group, max, mul, rect, select, sub } from 'haku-sdk/widgets'
import { periodSetting } from './chart-parts.ts'
import { todayLanes } from './chart-samples.ts'
import { moment } from './samples.ts'

// Timeline (P-HAK-18, Chart Widgets E): on and off for up to eight things, such as a door, an appliance or someone home,
// one lane each, today from midnight or over a rolling range that ends now. Earlier spans are muted, a span still going
// is in full colour, and the rest of the day stays empty. Each lane says how many times it opened in the range, or since
// when it has been on. A shared row of hours (or of time ago, for a rolling range) ends with a pill on now. One colour
// for the widget, which the Owner picks; the Owner binds, orders and renames the lanes.
// The Owner picks the range: today from midnight, or a rolling 6 h, 24 h or 7 days that ends now.
const offered = ['localDay', '6h', '24h', '7d'] as const
const settings = { label: textSetting('Name', 'Timeline'), color: colorSetting('Colour'), period: periodSetting('localDay', offered) }
const lanes = historyInput('lanes', 'history.state.v1', { window: setting(settings, 'period'), resolution: 'raw', maxItems: 48 }, { multiple: { max: 8 } })

const words = (expr: Parameters<typeof value>[0] | string, strong = false): WidgetNode => typeof expr === 'string'
  ? (strong ? text(expr, 'body', { size: 12, weight: 'medium' }) : level(text(expr, 'body', { size: 12 }), 'secondary'))
  : value(expr, { typography: { size: 12, weight: 'medium' }, fallback: '—' })

/** One lane: the entry's name and its short state, then its spans across today. Each lane keeps its height, so a taller
 * tile shows more lanes and a short one shows as many as fit, never one over the hours. */
const lane = repeatList(lanes.entries!, { limit: 8, axis: 'vertical', gap: 8, fill: true, fit: true, item: entry => modify(stack({ axis: 'vertical', align: 'stretch', gap: 5 },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 },
    // The name gives way to the state, which always shows in full.
    modify(level(text(entry['entry.name'], 'body', { size: 12, lines: 1 }), 'secondary'), frame({ width: 'fill' })),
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
    modifiers: [{ op: 'frame', width: 'fill', height: 8 }] } as WidgetNode,
), frame({ width: 'fill', height: 30 })) })

// The hours under the lanes: 00, 06, 12 and 18 at their place in the day and now in a pill, drawn from the host clock.
const hourAt = (h: number) => mul(sceneSize.width, h / 24)
const nowAt = mul(sceneSize.width, div(clock.minuteOfDay, 1440))
/** The pill's left edge (or centre, at 0) on now, kept inside the row. */
const pillAt = (offset: number) => add(clamp(nowAt, 15, add(sceneSize.width, -15)), offset)
const hours = scene('fill', [
  sceneText([0, 8], '00', 9.5, 'secondary', { anchor: 'start' }),
  // An hour label the pill would cover gives way to it.
  ...[6, 12, 18].map(h => group([sceneText([hourAt(h), 8], String(h).padStart(2, '0'), 9.5, 'secondary', { anchor: 'middle' })],
    { opacity: select(compare('lt', max(sub(hourAt(h), nowAt), sub(nowAt, hourAt(h))), 28), 0, 1) })),
  rect(pillAt(-15), 1, 30, 14, 'accent', 7),
  sceneText([pillAt(0), 8], 'NOW', 9, 'pillInk', { anchor: 'middle', weight: 'medium' }),
], { equivalent: 'Today' })

/** A rolling range ends now: its start and middle as time ago, and the pill on now at the right edge. */
const rolling = (equivalent: string, marks: readonly [number, string][]) => scene('fill', [
  ...marks.map(([at, words]) => sceneText([mul(sceneSize.width, at), 8], words, 9.5, 'secondary', { anchor: at === 0 ? 'start' : 'middle' })),
  rect(sub(sceneSize.width, 30), 1, 30, 14, 'accent', 7),
  sceneText([sub(sceneSize.width, 15), 8], 'NOW', 9, 'pillInk', { anchor: 'middle', weight: 'medium' }),
], { equivalent })
const rows: Record<(typeof offered)[number], WidgetNode> = {
  localDay: hours,
  '6h': rolling('Last 6 hours', [[0, '−6H'], [0.5, '−3H']]),
  '24h': rolling('Last 24 hours', [[0, '−24H'], [0.5, '−12H']]),
  '7d': rolling('Last 7 days', [[0, '−7D'], [4 / 7, '−3D']]),
}
const hourRow = offered.map(period => when({ ...rows[period], modifiers: [{ op: 'frame', width: 'fill', height: 16 }] } as WidgetNode,
  { field: setting(settings, 'period'), equals: period }))

const base = widget('haku.timeline', '1.0.0', 'Timeline', [lanes], {
  // 4 wide and 2 to 4 tall, like Category bars.
  '4x2, 4x3, 4x4': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    lane,
    ...hourRow,
  ),
}, settings, { pillInk: { light: '#ffffff', dark: '#101214' } })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { lanes: todayLanes() } })

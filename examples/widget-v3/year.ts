import {
  type V3Node, type V3SceneMark, backgroundSetting, textSetting, caption, clock, compare, div, group, level, mul, paint, rect, scene, sceneText,
  select, stack, text, widget,
} from '@haku/sdk/v3'
import { frameScene, palette } from './clock-date.ts'

// Year (HAK-273): the year in ISO weeks. 2x2 is a grid of rounded squares, 4x2 an uptime-style row of bars. Weeks gone
// are a faded key colour, this week the full key colour, weeks to come faint. A 52-week year leaves the last cell out.
// The grid and bars fit the real tile's inside (cols × 80 − 8 − 28 units, a little less at 75% zoom).

const round = (n: number) => Math.round(n * 100) / 100
/** Week `n` (1–53): its key-colour mark for gone and current weeks and its faint mark for weeks to come. */
function week(n: number, draw: (paint: string) => V3SceneMark): V3SceneMark[] {
  const exists = (marks: V3SceneMark) => n === 53 ? group([marks], { opacity: select(compare('lt', clock.weeksInYear, 53), 0, 1) }) : marks
  return [exists(group([draw('accent')], { opacity: select(compare('lt', n, clock.weekNumber), 0.32, select(compare('eq', n, clock.weekNumber), 1, 0)) })),
    exists(group([draw('ink')], { opacity: select(compare('gt', n, clock.weekNumber), 0.08, 0) }))]
}
const weeks = Array.from({ length: 53 }, (_, i) => i + 1)

function cells(columns: number, rows: number, w: number, h: number, gap: number): V3Node {
  const cw = round((w - gap * (columns - 1)) / columns), ch = round((h - gap * (rows - 1)) / rows)
  const marks = weeks.flatMap(n => {
    const i = n - 1
    return week(n, paint => rect(round((i % columns) * (cw + gap)), round(Math.floor(i / columns) * (ch + gap)), cw, ch, paint, 2.4))
  })
  return frameScene(scene([w, h], marks, { equivalent: clock.weekNumber }), w, h)
}

function bars(w: number, h: number): V3Node {
  const gap = 1.6, bw = round((w - gap * 52) / 53), bh = h - 11
  const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
  const marks: V3SceneMark[] = [
    ...weeks.flatMap(n => week(n, paint => rect(round((n - 1) * (bw + gap)), 0, bw, bh, paint, bw / 2))),
    // Month initials under the week each month usually starts in.
    group(months.map((m, i) => sceneText([round(Math.floor((i * 30.44 + 3) / 7) * (bw + gap)), h - 2.5], m, 6.5, 'quiet',
      { family: 'mono', anchor: 'start' })), { opacity: 0.58 }),
  ]
  return frameScene(scene([w, h], marks, { equivalent: clock.weekNumber }), w, h)
}

/** How far through the year today is, as a whole percentage. */
function percent(size: number): V3Node {
  const sign = size * 0.72, w = size * 2.3 + sign
  return frameScene(scene([w, size * 0.75], [
    sceneText([w - sign, size * 0.375], mul(div(clock.dayOfYear, clock.daysInYear), 100), size, 'ink', { weight: 300, anchor: 'end', digits: 0, numerals: 'proportional' }),
    sceneText([w, size * 0.375], '%', size, 'ink', { weight: 300, anchor: 'end' }),
  ], { equivalent: clock.dayOfYear }), w, size * 0.75)
}

const name = (field: typeof clock.weekday, size: number) => text(field, 'body', { size, weight: 550 })
const heading = (weekday: typeof clock.weekday, month: typeof clock.month, size: number) => stack({ axis: 'vertical', gap: 1 },
  stack({ axis: 'horizontal', gap: size * 0.28 }, name(weekday, size), name(clock.day, size)), paint(name(month, size), 'accentSecondary'))
const quiet = (...children: V3Node[]) => stack({ axis: 'horizontal', gap: 4 }, ...children.map(child => level(child, 'tertiary')))
const page = (head: V3Node, aside: V3Node, body: V3Node) => stack({ axis: 'vertical', justify: 'between', fill: true },
  stack({ axis: 'horizontal', justify: 'between', align: 'start' }, head, aside), body)

export default widget('haku.year', '1.0.0', 'Year', [], {
  '2x2': page(heading(clock.weekday, clock.monthShort, 18),
    stack({ axis: 'vertical', align: 'end' }, quiet(caption('Week'), caption(clock.weekNumber)), quiet(caption('of'), caption(clock.weeksInYear))),
    cells(9, 6, 120, 74, 2)),
  '4x2': page(heading(clock.weekdayLong, clock.monthLong, 24),
    stack({ axis: 'vertical', align: 'end', gap: 2 }, percent(24), quiet(caption('of'), caption(clock.year))),
    bars(280, 56)),
}, { label: textSetting('Name', 'Year'), background: backgroundSetting() }, palette)

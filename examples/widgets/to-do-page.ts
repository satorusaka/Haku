import { clock, frame, level, modify, padding, preview, scene, sceneText, setting, stack, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { pageInset, sizedPageLayouts } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'
import { moment } from './samples.ts'
import { allDone, left, line, lists, named, palette, sampleLists, serif, settings, tasks, tomorrow, unnamed } from './to-do-parts.ts'

// To-do list (HAK-737): the day's tasks as a Full Page, with tomorrow's in the corner. A row is large enough to tap in passing.

const column = (options: object, ...children: WidgetNode[]) => stack({ axis: 'vertical', ...options }, ...children)
const row = (options: object, ...children: WidgetNode[]) => stack({ axis: 'horizontal', ...options }, ...children)

const words = (field: WidgetRef) => serif(field, 60, 300, { italic: true, tracking: 'tight', lines: 1 })
const title = [when(words(clock.weekdayLong), unnamed), when(words(setting(settings, 'label')), named)]
const remaining = left(count => row({ align: 'baseline', justify: 'start', gap: 7 },
  value(count, { digits: 0, level: 'secondary', typography: { family: 'serif', size: 23, weight: 320 } }), level(serif('left', 23, 320), 'secondary')))
const next = tomorrow(3, serif('Tomorrow', 17, 600), task => level(serif(task.title!, 17, 330, { leading: 'relaxed', lines: 1 }), 'secondary'))
const list = modify(column({ align: 'stretch', fill: true },
  tasks({ limit: 40, row: line({ size: 23, box: 26, inset: 13, gap: 16 }), empty: allDone(60), more: 15 })), frame('fill'))
const lines = row({ gap: 22, justify: 'start' }, ...complicationLines(2, 15))

/** The room either side of the day for what an italic letter draws past its own width: the end of a y, the tail of a j. */
const OVERHANG = 12
/** The day in its corner. A long one, or a long name, is drawn smaller instead of cut short. */
const large = (width: number) => {
  const drawn = (field: WidgetRef) => modify(scene([width + OVERHANG * 2, 84], [
    sceneText([OVERHANG, 40], field, 72, 'ink', { family: 'serif', weight: 300, italic: true, anchor: 'start', maxWidth: width }),
  ], { equivalent: field }), frame({ width: width + OVERHANG * 2, height: 84 }))
  return [when(drawn(clock.weekdayLong), unnamed), when(drawn(setting(settings, 'label')), named)]
}

// A page with more room shows more tasks. Its type stays the same. The day's column reaches into the page's inset and the
// gap beside it by the overhang, and everything under the day is set back in by as much.
const landscape = (roomy: boolean) => {
  const width = roomy ? 360 : 240, side = roomy ? 60 : 36, inset = pageInset(roomy ? 48 : 28, side)
  const setIn = (node: WidgetNode) => modify(node, padding({ horizontal: OVERHANG, vertical: 0 }))
  return { padding: { ...inset, start: side - OVERHANG }, root: row({ align: 'stretch', fill: true, gap: (roomy ? 60 : 32) - OVERHANG },
    modify(column({ align: 'stretch', justify: 'between', fill: true, gap: 16 },
      column({ align: 'start', gap: 8 }, ...large(width), row({ justify: 'start' }, setIn(remaining))), setIn(column({ align: 'stretch', gap: 16 }, next, lines))),
    frame({ width: width + OVERHANG * 2 })), list) }
}
const portrait = (roomy: boolean) => ({ padding: pageInset(roomy ? 48 : 28, roomy ? 44 : 26), root: column({ align: 'stretch', fill: true, gap: roomy ? 28 : 18 },
  row({ align: 'baseline', justify: 'between', gap: 16 }, ...title, remaining), list, next, lines) })

const page = widget('haku.to-do-page', '1.0.0', 'To-do list', [lists], sizedPageLayouts(landscape, portrait), settings, palette, undefined, places(2))
export default preview(page, { ...moment, reports: { lists: sampleLists } })

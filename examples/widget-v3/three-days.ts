import { background, calendarInput, clip, dayColumns, level, modify, padding, stack, text, tone, value, widget } from '@haku/sdk/v3'
import type { V3Ref } from '@haku/sdk/v3'
import { eventChip } from './calendar-chip.ts'

type Fields = Readonly<Record<string,V3Ref>>
// 3 Days (Calendar Round 3): today and the next two days, timed cards with the start above the title.
function card(item:Fields) {
  return modify(stack({ axis: 'vertical', align: 'start', justify: 'start', gap: 1 },
    { ...value(item.start, { format: 'time', typography: { family: 'mono', weight: 'regular', size: 9 } }), accent: true },
    { ...text(item.title, 'title', { weight: 'medium', size: 11, numerals: 'proportional' }), accent: true }),
  padding(4), background('accentWash'), clip(4), tone(item.calendarIndex))
}
const calendar = calendarInput('calendar', { span: 'days3', maxItems: 40 })
export default widget('demo.three-days', '1.0.0', '3 Days', [calendar], {
  '4x2': dayColumns(calendar.events, 3, { item: card, chip: eventChip, slots: 1,
    empty: level(text('No more events', 'label', { weight: 'regular', size: 10 }), 'tertiary') }),
})

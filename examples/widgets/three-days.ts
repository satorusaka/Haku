import { background, calendarInput, clip, dayColumns, modify, padding, stack, text, textSetting, tone, value, widget, preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'
import type { WidgetRef } from 'haku-sdk/widgets'
import { eventChip, keep } from './calendar-chip.ts'

type Fields = Readonly<Record<string,WidgetRef>>
// 3 Days (Calendar Round 3): today and the next two days, timed cards with the start above the title.
function card(item:Fields) {
  return modify(stack({ axis: 'vertical', align: 'start', justify: 'start', gap: 1 },
    { ...value(item.start, { format: 'time', typography: { family: 'mono', weight: 'regular', size: 9 } }), accent: true },
    { ...text(item.title, 'title', { weight: 'medium', size: 11, numerals: 'proportional' }), accent: true }),
  padding(4), background('accentWash'), clip(4), tone(item.color, keep))
}
const calendar = calendarInput('calendar', { span: 'days3', maxItems: 40 }, { multiple: {} })
const base = widget('demo.three-days', '1.0.0', '3 Days', [calendar], {
  // A day with nothing left stays empty, without a "No more events" note.
  '3x2, 4x2, 5x2, 6x2, 7x2, 4x3, 5x3, 6x3, 7x3, 8x3, 4x4, 5x4, 6x4, 7x4, 8x4': dayColumns(calendar.events, 3, { item: card, chip: eventChip, slots: 1 }),
}, { label: textSetting('Name', '3 Days') })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

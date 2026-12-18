import { calendarInput, textSetting, weekColumns, widget, preview } from '@haku/sdk/v3'
import { moment, calendarRange } from './samples.ts'
import { eventChip } from './calendar-chip.ts'

// Week (Calendar Round 3): the week containing today, every event a chip in stable lanes.
const calendar = calendarInput('calendar', { span: 'week', maxItems: 60 }, { multiple: { max: 8 } })
const base = widget('demo.week', '1.0.0', 'Week', [calendar], {
  // Ranges (doc 36): four chips a day on two and three rows, six from four.
  '4x2..8x3': weekColumns(calendar.events, { chip: eventChip, slots: 4 }),
  '4x4..8x6': weekColumns(calendar.events, { chip: eventChip, slots: 6 }),
}, { label: textSetting('Name', 'Week') })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

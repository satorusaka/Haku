import { calendarInput, textSetting, weekColumns, widget, preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'
import { eventChip } from './calendar-chip.ts'

// Week (Calendar Round 3): the week containing today, every event a chip in stable lanes.
const calendar = calendarInput('calendar', { span: 'week', maxItems: 60 }, { multiple: {} })
const base = widget('demo.week', '1.0.0', 'Week', [calendar], {
  // Ranges (doc 36): four chips a day on two and three rows, six from four.
  '4x2, 5x2, 6x2, 7x2, 8x2, 4x3, 5x3, 6x3, 7x3, 8x3': weekColumns(calendar.events, { chip: eventChip, slots: 4 }),
  '4x4, 5x4, 6x4, 7x4, 8x4': weekColumns(calendar.events, { chip: eventChip, slots: 6 }),
}, { label: textSetting('Name', 'Week') })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

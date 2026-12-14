import { calendarInput, weekColumns, widget } from '@haku/sdk/v3'
import { eventChip } from './calendar-chip.ts'

// Week (Calendar Round 3): the week containing today, every event a chip in stable lanes.
const calendar = calendarInput('calendar', { span: 'week', maxItems: 60 })
export default widget('demo.week', '1.0.0', 'Week', [calendar], {
  '4x2': weekColumns(calendar.events, { chip: eventChip, slots: 4 }),
  '6x2': weekColumns(calendar.events, { chip: eventChip, slots: 4 }),
})

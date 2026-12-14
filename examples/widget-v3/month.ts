import { calendarInput, choiceSetting, minical, monthGrid, setting, widget } from '@haku/sdk/v3'
import { eventChip } from './calendar-chip.ts'

// Month (Calendar Round 3): a compact minical at 2×2, a grid with lanes of event chips at 4×4 and 6×4.
const settings = { month: choiceSetting('Show', 0, [
  { value: -1, label: 'Previous month' }, { value: 0, label: 'This month' }, { value: 1, label: 'Next month' },
]) }
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 })
const month = setting(settings, 'month')
export default widget('demo.month', '1.0.0', 'Month', [calendar], {
  '2x2': minical(calendar.events, { month }),
  '4x4': monthGrid(calendar.events, { month, chip: eventChip, slots: 2 }),
  '6x4': monthGrid(calendar.events, { month, chip: eventChip, slots: 2 }),
}, settings)

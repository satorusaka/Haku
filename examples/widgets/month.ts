import { calendarInput, choiceSetting, textSetting, minical, monthGrid, setting, widget, preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'
import { eventChip } from './calendar-chip.ts'

// Month (Calendar Round 3): a compact minical from 2×2 to 3×3, a grid with lanes of event
// chips from 4×3 to 8×8.
const settings = { label: textSetting('Name', 'Month'), month: choiceSetting('Month', 0, [
  { value: -1, label: 'Previous' }, { value: 0, label: 'This' }, { value: 1, label: 'Next' },
]) }
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: {} })
const month = setting(settings, 'month')
const base = widget('demo.month', '1.0.0', 'Month', [calendar], {
  '2x2, 3x2, 3x3': minical(calendar.events, { month }),
  // Ranges (doc 36): two chips a day up to five rows tall, three from six.
  '4x3..8x5': monthGrid(calendar.events, { month, chip: eventChip, slots: 2 }),
  '4x6..8x8': monthGrid(calendar.events, { month, chip: eventChip, slots: 3 }),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

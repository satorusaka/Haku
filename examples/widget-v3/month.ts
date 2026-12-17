import { calendarInput, choiceSetting, textSetting, minical, monthGrid, setting, widget, preview } from '@haku/sdk/v3'
import { moment, calendarRange } from './samples.ts'
import { eventChip } from './calendar-chip.ts'

// Month (Calendar Round 3): a compact minical at 2×2, a grid with lanes of event chips at 4×4 and 6×4.
const settings = { label: textSetting('Name', 'Month'), month: choiceSetting('Month', 0, [
  { value: -1, label: 'Previous' }, { value: 0, label: 'This' }, { value: 1, label: 'Next' },
]) }
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: { max: 8 } })
const month = setting(settings, 'month')
const base = widget('demo.month', '1.0.0', 'Month', [calendar], {
  '2x2': minical(calendar.events, { month }),
  '4x4': monthGrid(calendar.events, { month, chip: eventChip, slots: 2 }),
  '6x4': monthGrid(calendar.events, { month, chip: eventChip, slots: 2 }),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

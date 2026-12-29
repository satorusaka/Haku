import { calendarInput, minical, stack, textSetting, widget, preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'
import { agenda } from './upcoming.ts'

// Up Next + Month (Calendar Round 3): the agenda and this month from one month range, so today and coverage match.
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: {} })
const base = widget('demo.up-next-month', '1.0.0', 'Up Next + Month', [calendar], {
  '4x2, 6x2, 5x3, 6x3, 4x4, 6x4, 7x4, 8x4': stack({ axis: 'horizontal', align: 'stretch', justify: 'between', gap: 14, fill: true },
    agenda(calendar.events, { one: 'event', other: 'events' }, 12, 'inline', 3), minical(calendar.events)),
}, { label: textSetting('Name', 'Up Next + Month') })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

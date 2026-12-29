import { calendarInput, minical, stack, textSetting, widget, preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'

// Two Months (Calendar Round 3): this month and next side by side, each with its own heading.
const calendar = calendarInput('calendar', { span: 'twoMonths', maxItems: 80 }, { multiple: {} })
const base = widget('demo.two-months', '1.0.0', 'Two Months', [calendar], {
  '4x2, 5x2, 6x2, 5x3, 6x3, 7x4, 8x4': stack({ axis: 'horizontal', align: 'stretch', justify: 'between', gap: 14, fill: true },
    minical(calendar.events, { month: 0 }), minical(calendar.events, { month: 1 })),
}, { label: textSetting('Name', 'Two Months') })

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { calendar: calendarRange() } })

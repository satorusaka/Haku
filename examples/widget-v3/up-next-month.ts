import { calendarInput, minical, stack, widget } from '@haku/sdk/v3'
import { agenda } from './upcoming.ts'

// Up Next + Month (Calendar Round 3): the agenda and this month from one month range, so today and coverage match.
const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 })
export default widget('demo.up-next-month', '1.0.0', 'Up Next + Month', [calendar], {
  '4x2': stack({ axis: 'horizontal', align: 'stretch', justify: 'between', gap: 14, fill: true },
    agenda(calendar.events, { one: 'event', other: 'events' }, 4, 'inline', 3), minical(calendar.events)),
})

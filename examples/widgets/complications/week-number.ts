import { clock, concat, defineComplication } from 'haku-sdk/widgets'

// The ISO week number.
export default defineComplication({
  key: 'haku.week-number', release: '1.0.0', title: 'Week number', shape: 'inline',
  content: { icon: 'calendar_view_week', text: clock.weekNumber, label: 'Week', spoken: concat('Week ', clock.weekNumber), short: concat('Week ', clock.weekNumber) },
})

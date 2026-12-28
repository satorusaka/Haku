import { clock, concat, defineComplication } from 'haku-sdk/widgets'

// The date, such as "Saturday 12 Dec".
export default defineComplication({
  key: 'haku.today', release: '1.0.0', title: 'Date', shape: 'inline',
  content: {
    icon: 'calendar_today', text: concat(clock.day, ' ', clock.monthShort), label: clock.weekdayLong,
    spoken: concat(clock.weekdayLong, ' ', clock.day, ' ', clock.monthLong), short: concat(clock.day, ' ', clock.monthShort),
  },
})

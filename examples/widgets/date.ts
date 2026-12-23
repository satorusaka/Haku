import { clock, concat, defineComplication } from 'haku-sdk/widgets'

// Date (doc 29): a text complication, such as "Tue 15" with the month as its label. A face may set it in capitals.
export default defineComplication({
  key: 'demo.date', release: '1.0.0', title: 'Date', shape: 'text',
  content: {
    text: concat(clock.weekday, ' ', clock.day),
    label: clock.monthShort,
    spoken: concat(clock.weekday, ' ', clock.day, ' ', clock.monthShort),
    short: clock.day,
  },
})

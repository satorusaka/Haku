import { DateText, defineWidget, HStack, Shape, Spacer, text, VStack } from '../src/index.ts'

// Date (ADR-032, HAK-140): the weekday as a caption by a key LED, the day in Geist Light and the month on the surface.
const weekday = HStack([Shape('circle', 'accent'), DateText('weekday')], { gap: 2 })

export default defineWidget({
  key: 'haku.date', release: '3.1.1', title: 'Date',
  settings: { label: text('Name', 'Date') },
  layouts: {
    '2x2': VStack([weekday, Spacer(), VStack([DateText('day'), DateText('monthYear')], { gap: 1.5 })], { gap: 0 }),
    // One row is too short to stack the weekday over the day, so the day stands beside the weekday and month.
    '2x1': HStack([DateText('day'), VStack([weekday, DateText('monthYear')], { gap: 0.5 })], { gap: 3, align: 'center' }),
  },
})

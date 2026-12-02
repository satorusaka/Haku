import { DateText, defineWidget, HStack, Shape, Spacer, VStack } from '../src/index.ts'

// Date (ADR-032, HAK-140): the weekday as a caption by a key LED, the day in Geist Light and the month on the surface.
const weekday = HStack([Shape('circle', 'accent'), DateText('weekday')], { gap: 2 })

export default defineWidget({
  key: 'haku.date', release: '3.0.0', title: 'Date',
  settings: { label: 'Date' },
  layouts: {
    '2x2': VStack([weekday, Spacer(), VStack([DateText('day'), DateText('monthYear')], { gap: 1.5 })], { gap: 0 }),
    '2x1': VStack([weekday, HStack([DateText('day'), Spacer(), DateText('monthYear')], { align: 'end' })], { gap: 1, justify: 'center' }),
  },
})

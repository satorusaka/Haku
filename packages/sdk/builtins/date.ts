import { DateText, defineWidget, VStack } from '../src/index.ts'

export default defineWidget({
  key: 'haku.date', release: '2.0.0', title: 'Date',
  settings: { label: 'Date' },
  layouts: {
    '2x2': VStack([DateText('short'), DateText('long')], { justify: 'center' }),
    '2x1': DateText('long'),
  },
})

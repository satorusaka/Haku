import { DateText, defineWidget, HStack, setting, Time, VStack } from '../src/index.ts'

const time = Time({ hourCycle: setting('hourCycle') })

export default defineWidget({
  key: 'haku.clock', release: '2.1.0', title: 'Clock',
  settings: { label: 'Clock', hourCycle: 'h23' },
  layouts: {
    '2x2': VStack([time, DateText('long')]),
    '4x2': HStack([time, DateText('long')], { gap: 3 }),
    '2x1': time,
    // The screen saver's default (ADR-030): a large time and date, centred on the whole screen.
    full: VStack([time, DateText('long')], { align: 'center', justify: 'center', gap: 2 }),
  },
})

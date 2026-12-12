import { background, Caption, DateText, defineWidget, hourCycle, HStack, setting, Spacer, text, Time, VStack } from '../src/index.ts'

// Clock (ADR-032, HAK-140): the time in Geist Light on the surface, no well. A clock needs no name on the tile, so the
// mono caption shows only when the optional `caption` setting has text (a place, such as Singapore); `label` names the
// widget in Studio. The time follows the household's Time format unless the Clock picks 24-hour or 12-hour (ADR-040).
// `background` lets an Owner remove the tile's surface, leaving the time on the page (ADR-032, bare tiles).
const time = Time({ hourCycle: setting('hourCycle') })
const label = Caption(setting('caption'), { when: setting('caption') })

export default defineWidget({
  key: 'haku.clock', release: '3.3.0', title: 'Clock',
  settings: { label: text('Name', 'Clock'), caption: text('Caption', ''), hourCycle: hourCycle('Clock', 'auto'),
    background: background('Background', true) },
  layouts: {
    '2x2': VStack([label, Spacer(), VStack([time, DateText('long')], { gap: 1.5 })], { gap: 0 }),
    '4x2': VStack([label, Spacer(), HStack([time, Spacer(), DateText('long')], { align: 'end' })], { gap: 0 }),
    '2x1': VStack([label, HStack([time, Spacer(), DateText('short', { role: 'label' })], { align: 'end' })], { gap: 1, justify: 'center' }),
    // The screen saver's default (ADR-030): a large time and date, centred on the whole screen.
    full: VStack([time, DateText('long')], { align: 'center', justify: 'center', gap: 2 }),
  },
})

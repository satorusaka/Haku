import { and, Button, defineWidget, eq, format, HStack, Icon, icon, join, match, not, Overlay, Ring, setting, Spacer, text } from '../src/index.ts'
import { iconSetting } from './controls.ts'
import { canStop, closing, field, isClosed, isOpen, moving, movingWords, nameBlock, opening, position, state, stateLine } from './cover-parts.ts'

// Garage door (directions D and E) for garage doors, gates and doors that open and close. Open is the state worth
// noticing, so the tile turns amber (the attention tone) and says how long: "Open · 12 min". No confirmation (Jimmy,
// 6 Dec 2026). 2×2 (D): tap the tile to open or close; while it moves the chip becomes Stop inside a ring that shows how
// far it has gone, or turns when the door reports no position. 4×1 (E): one button that reads Open, Close or Stop.
const openFor = join(' · ', 'Open', format.elapsed(field('since')))
// Where it is: "Closed", "Open · 12 min", "Opening · 40%" (or "Opening" without a position).
const lines = stateLine([['Closed', isClosed], [openFor, isOpen], [movingWords('Opening'), opening], [movingWords('Closing'), closing]])
const toggle = Button('cover', 'open', {
  // Open when closed, close when open, stop while it moves. A door without Stop stays put until it gets there.
  actionCases: { value: state, cases: { open: 'close', opening: 'stop', closing: 'stop' } },
  label: join(' ', match(state, { closed: 'Open', open: 'Close', opening: 'Stop', closing: 'Stop' }), setting('label')),
  content: [
    Icon(iconSetting, { chip: true, when: not(moving) }),
    Overlay([
      Icon('stop', { chip: true, fill: true, when: field('supports.stop') }),
      Icon(iconSetting, { chip: true, when: not(field('supports.stop')) }),
      Ring(position, { indeterminate: eq(position, null) }),
    ], { when: moving }),
    nameBlock(lines),
  ],
})

export default defineWidget({
  key: 'haku.garage', release: '1.1.0', title: 'Garage door',
  inputs: { cover: 'cover.position.v1' },
  settings: { label: text('Name', 'Garage'), icon: icon('Icon', 'garage_home') },
  container: { attention: isOpen },
  layouts: {
    '2x2': toggle,
    '4x1': HStack([
      Icon(iconSetting, { chip: true }),
      nameBlock(lines),
      Spacer(),
      Button('cover', 'open', { label: 'Open', icon: { name: 'keyboard_arrow_up' }, presentation: 'pill', when: and(isClosed, field('supports.open')) }),
      Button('cover', 'close', { label: 'Close', icon: { name: 'keyboard_arrow_down' }, presentation: 'pill', when: and(isOpen, field('supports.close')) }),
      Button('cover', 'stop', { label: 'Stop', icon: { name: 'stop' }, presentation: 'pill', accent: true, when: canStop }),
    ], { gap: 3 }),
  },
  preview: {
    inputs: { cover: { state: 'closed', position: null, since: null, deviceClass: 'garage', supports: { open: true, close: true, stop: true, position: false } } },
    settings: { label: 'Garage' },
  },
})

import { attention, button, frame, modify, optional, disc, icon, iconSetting, setting, stack, textSetting, value, widget, preview } from '@haku/sdk/v3'
import { moment } from './samples.ts'
import type { V3Node, V3Predicate } from '@haku/sdk/v3'
import { chip, cover, coverButton, is, movingLine, moving, nameBlock, position, supports } from './covers.ts'
import { secondary } from './switches.ts'

// Garage door (directions D and E, HAK-310) for garage doors, gates and doors that open and close. Open is the state
// worth noticing, so the tile turns amber (the attention tone) and says how long: "Open · 12 min". No confirmation
// (Jimmy, 6 Dec 2026). 2×2 (D): tap the tile to open or close; while it moves the chip becomes Stop inside a ring that
// shows how far it has gone, or turns when the door reports no position. 4×1 (E): one button that reads Open, Close or Stop.
const settings = { label: textSetting('Name', 'Garage'), icon: iconSetting('Icon', 'garage_home') }
const name = setting(settings, 'label'), glyph = setting(settings, 'icon')
// How long it has been open goes first when the line doesn't fit, leaving "Open".
const openFor = stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, secondary('Open'), optional(stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, secondary('·'),
  value(cover.field('since'), { format: 'elapsed', typography: { size: 13, weight: 'regular' }, level: 'secondary' }))))
// Where it is: "Closed", "Open · 12 min" ("Open" when it doesn't say since when), "Opening · 40%".
const lines: V3Node[] = [
  { ...secondary('Closed'), when: [is('closed')] },
  { ...openFor, when: [is('open'), { field: cover.field('since'), present: true }] },
  { ...secondary('Open'), when: [is('open'), { field: cover.field('since'), present: false }] },
  ...movingLine('Opening'), ...movingLine('Closing'),
]
// The chip: the Owner's icon at rest; while moving, Stop (or the icon, for a door without Stop) inside the ring.
const face = (size: 14 | 16): V3Node => stack({ axis: 'vertical', align: 'start', justify: 'between', fill: true },
  { ...chip(glyph), when: [{ any: [is('open'), is('closed')] }] },
  { ...disc(icon('stop', undefined, 20, true), false, position), when: [moving, supports('stop')] },
  { ...disc(icon(glyph, undefined, 20), false, position), when: [moving, { ...supports('stop'), not: true }] },
  // The name takes the tile's width, so a long name wraps and ends in an ellipsis instead of running off.
  modify(nameBlock(name, lines, size), frame({ width: 'fill' })),
)
// The whole 2×2 tile is one button: open when closed, close when open, stop while it moves.
const tap = (action: 'open' | 'close' | 'stop', label: string, when: V3Predicate[]): V3Node =>
  ({ ...button(undefined, cover.action(action), { label, plain: true, style: () => face(16) }), when })
const open: V3Predicate[] = [is('open')]

const base = widget('demo.garage', '1.0.0', 'Garage door', [cover], {
  '2x2': attention(stack({ axis: 'vertical', align: 'stretch', fill: true },
    tap('open', 'Open', [is('closed')]),
    tap('close', 'Close', [is('open')]),
    tap('stop', 'Stop', [moving, supports('stop')]),
    { ...face(16), when: [moving, { ...supports('stop'), not: true }] },
  ), open),
  '4x1..6x1': attention(stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true },
    chip(glyph),
    // Stretched, so a long name truncates instead of pushing the buttons off the tile (HAK-295 follow-up).
    stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, nameBlock(name, lines, 14)),
    coverButton('open', 'pill', 'Open', [is('closed'), supports('open')], 'Open'),
    coverButton('close', 'pill', 'Close', [is('open'), supports('close')], 'Close'),
    coverButton('stop', 'pill', 'Stop', [moving, supports('stop')], 'Stop'),
  ), open),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Garage' }, reports: { cover: { state: 'closed', position: 0, since: null, deviceClass: 'garage', supports: { open: true, close: true, stop: true, position: false } } } })

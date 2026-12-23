import { iconSetting, setting, stack, textSetting, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { chip, cover, coverButton, is, movingLine, nameBlock, restLines, supports } from './covers.ts'

// Cover (direction C, HAK-310): Up and Down for blinds, shades and awnings you open and close more than you position.
// While it moves, the arrow for that direction becomes a lit Stop, so there are never three buttons. The state line
// says where it is ("60% open") or where it is going ("Opening · 72%"). Works with or without a position.
const settings = { label: textSetting('Name', 'Cover'), icon: iconSetting('Icon', 'blinds') }
const name = setting(settings, 'label'), glyph = setting(settings, 'icon')
const lines = [...movingLine('Opening'), ...movingLine('Closing'), ...restLines]
const stopping = (direction: 'opening' | 'closing'): WidgetPredicate[] => [is(direction), supports('stop')]
const notStopping = (direction: 'opening' | 'closing'): WidgetPredicate => ({ any: [{ ...is(direction), not: true }, { ...supports('stop'), not: true }] })
const buttons = (shape: 'round' | 'wide'): WidgetNode[] => [
  coverButton('stop', shape, 'Stop', stopping('opening')),
  coverButton('open', shape, 'Open', [supports('open'), notStopping('opening')]),
  coverButton('stop', shape, 'Stop', stopping('closing')),
  coverButton('close', shape, 'Close', [supports('close'), notStopping('closing')]),
]

const base = widget('demo.cover', '1.0.0', 'Cover', [cover], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'start' }, chip(glyph)),
    stack({ axis: 'vertical', align: 'stretch', gap: 4 }, nameBlock(name, lines, 16),
      stack({ axis: 'horizontal', align: 'center', gap: 8 }, ...buttons('wide'))),
  ),
  '4x1..6x1': stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true },
    chip(glyph),
    // Stretched, so a long name truncates instead of pushing the buttons off the tile (HAK-295 follow-up).
    stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, nameBlock(name, lines, 14)),
    stack({ axis: 'horizontal', align: 'center', gap: 8 }, ...buttons('round')),
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Patio awning' }, reports: { cover: { state: 'closed', position: 0, since: null, deviceClass: 'awning', supports: { open: true, close: true, stop: true, position: true } } } })

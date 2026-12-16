import { iconSetting, setting, stack, textSetting, widget } from '@haku/sdk/v3'
import type { V3Node, V3Predicate } from '@haku/sdk/v3'
import { chip, cover, coverButton, is, movingLine, nameBlock, restLines, supports } from './covers.ts'

// Cover (direction C, HAK-310): Up and Down for blinds, shades and awnings you open and close more than you position.
// While it moves, the arrow for that direction becomes a lit Stop, so there are never three buttons. The state line
// says where it is ("60% open") or where it is going ("Opening · 72%"). Works with or without a position.
const settings = { label: textSetting('Name', 'Cover'), icon: iconSetting('Icon', 'blinds') }
const name = setting(settings, 'label'), glyph = setting(settings, 'icon')
const lines = [...movingLine('Opening'), ...movingLine('Closing'), ...restLines]
const stopping = (direction: 'opening' | 'closing'): V3Predicate[] => [is(direction), supports('stop')]
const notStopping = (direction: 'opening' | 'closing'): V3Predicate => ({ any: [{ ...is(direction), not: true }, { ...supports('stop'), not: true }] })
const buttons = (shape: 'round' | 'wide'): V3Node[] => [
  coverButton('stop', shape, 'Stop', stopping('opening')),
  coverButton('open', shape, 'Open', [supports('open'), notStopping('opening')]),
  coverButton('stop', shape, 'Stop', stopping('closing')),
  coverButton('close', shape, 'Close', [supports('close'), notStopping('closing')]),
]

export default widget('demo.cover', '1.0.0', 'Cover', [cover], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true },
    stack({ axis: 'horizontal', align: 'start' }, chip(glyph)),
    stack({ axis: 'vertical', align: 'stretch', gap: 4 }, nameBlock(name, lines, 16),
      stack({ axis: 'horizontal', align: 'center', gap: 8 }, ...buttons('wide'))),
  ),
  '4x1': stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true },
    chip(glyph),
    stack({ axis: 'vertical', align: 'start', justify: 'center', fill: true }, nameBlock(name, lines, 14)),
    stack({ axis: 'horizontal', align: 'center', gap: 8 }, ...buttons('round')),
  ),
}, settings)

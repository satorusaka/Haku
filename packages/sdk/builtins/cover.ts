import { and, Button, defineWidget, HStack, Icon, icon, not, Spacer, text, VStack } from '../src/index.ts'
import { iconSetting } from './controls.ts'
import { closing, field, movingWords, nameBlock, opening, restLines, stateLine } from './cover-parts.ts'

// Cover (direction C): Up and Down for blinds, shades and awnings you open and close more than you position. While it
// moves, the arrow for that direction becomes a lit Stop, so there are never three buttons. The state line says where it
// is ("60% open") or where it is going ("Opening · 72%"). Works with or without a position.
const up = [
  Button('cover', 'stop', { icon: { name: 'stop' }, label: 'Stop', presentation: 'pill', accent: true, when: and(opening, field('supports.stop')) }),
  Button('cover', 'open', { icon: { name: 'keyboard_arrow_up' }, presentation: 'pill', when: and(field('supports.open'), not(and(opening, field('supports.stop')))) }),
]
const down = [
  Button('cover', 'stop', { icon: { name: 'stop' }, label: 'Stop', presentation: 'pill', accent: true, when: and(closing, field('supports.stop')) }),
  Button('cover', 'close', { icon: { name: 'keyboard_arrow_down' }, presentation: 'pill', when: and(field('supports.close'), not(and(closing, field('supports.stop')))) }),
]
// The stop buttons carry a label for screen readers only: a round button shows its glyph alone.
const round = (nodes: ReturnType<typeof Button>[], grow = false) => nodes.map(node => {
  if (node.type !== 'button') return node
  const { label: _label, ...rest } = node
  return { ...rest, ...(grow ? { grow: true } : {}) }
})
const lines = stateLine([[movingWords('Opening'), opening], [movingWords('Closing'), closing], ...restLines])

export default defineWidget({
  key: 'haku.cover', release: '1.1.0', title: 'Cover',
  inputs: { cover: 'cover.position.v1' },
  settings: { label: text('Name', 'Cover'), icon: icon('Icon', 'blinds') },
  layouts: {
    '2x2': VStack([
      Icon(iconSetting, { chip: true }),
      Spacer(),
      nameBlock(lines),
      HStack([...round(up, true), ...round(down, true)], { gap: 2 }),
    ], { gap: 1 }),
    '4x1': HStack([
      Icon(iconSetting, { chip: true }),
      nameBlock(lines),
      Spacer(),
      HStack([...round(up), ...round(down)], { gap: 2 }),
    ], { gap: 3 }),
  },
  preview: {
    inputs: { cover: { state: 'open', position: 60, since: null, deviceClass: 'blind', supports: { open: true, close: true, stop: true, position: true } } },
    settings: { label: 'Bedroom blinds' },
  },
})

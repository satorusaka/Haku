import { defineWidget, format, Slider, text, Value, VStack } from '../src/index.ts'
import { canStop, closing, isClosed, isOpen, nameBlock, opening, position, stateLine } from './cover-parts.ts'

// Blind (direction B) for blinds, shades, curtains and shutters with a position. The tile draws the blind: slats hang
// from the top down to a lit edge at the closed amount, so 60% open reads at a glance. Drag, or tap where the edge
// should go, to set the position. While it moves, a lit Stop chip shows top right and the line says Opening or Closing.
// A tall 2×4 suits a window.
const blind = Slider('cover', 'setPosition', position, { min: 0, max: 100 }, {
  axis: 'vertical', presentation: 'slats', stop: { action: 'stop', when: canStop },
  content: [
    nameBlock([]),
    VStack([
      Value(format.percent(position), { transition: 'numberRoll' }),
      ...stateLine([['Opening', opening], ['Closing', closing], ['Open', isOpen], ['Closed', isClosed]]),
    ], { gap: 0 }),
  ],
})

export default defineWidget({
  key: 'haku.blind', release: '1.0.0', title: 'Blind',
  inputs: { cover: 'cover.position.v1' },
  settings: { label: text('Name', 'Blind') },
  layouts: { '2x2': blind, '2x4': blind },
  preview: {
    inputs: { cover: { state: 'open', position: 60, since: null, deviceClass: 'blind', supports: { open: true, close: true, stop: true, position: true } } },
    settings: { label: 'Bedroom blinds' },
  },
})

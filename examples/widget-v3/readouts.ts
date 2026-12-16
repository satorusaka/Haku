// Readout and Status (ADR-033) share v2's readout template: a mono caption naming the thing with its icon at the end,
// over the reading. At 2×1 the reading sits under the caption; at 2×2 it drops to the foot of the tile, and the name may
// take two lines. Readout's reading is a Thin number with its unit; Status reads a word, such as Open, in the title type.
import { icon, stack, text } from '@haku/sdk/v3'
import type { V3Node, V3Ref } from '@haku/sdk/v3'

/** The caption over the reading: the name, then the Owner's icon at 16 at the end. */
const heading = (name: V3Ref, glyph: V3Ref, lines: number, filled?: V3Ref): V3Node => stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
  text(name, 'caption', { lines }),
  icon(glyph, undefined, 16, filled),
)

/**
 * The 2×1 and 2×2 layouts. `reading` gets the footprint's reading, small at 2×1 and large at 2×2. `filled` takes the
 * icon's filled form while it holds, as v2 does on a lit tile.
 */
export const readoutLayouts = (name: V3Ref, glyph: V3Ref, reading: (size: 'small' | 'large') => V3Node, filled?: V3Ref) => ({
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 4, fill: true }, heading(name, glyph, 1, filled), reading('small')),
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true }, heading(name, glyph, 2, filled), reading('large')),
})

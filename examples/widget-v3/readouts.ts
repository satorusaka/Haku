// Readout and Status (ADR-033) share v2's readout template: a mono caption naming the thing with its icon at the end,
// over the reading. At 2×1 the reading sits under the caption; at 2×2 it drops to the foot of the tile, and the name may
// take two lines. Readout's reading is a Thin number with its unit; Status reads a word, such as Open, in the title type.
import { icon, stack, text } from '@haku/sdk/v3'
import type { V3Node, V3Ref } from '@haku/sdk/v3'

/** The caption over the reading: the name, then the Owner's icon at 14 at the end, as v2. */
const heading = (name: V3Ref, glyph: V3Ref, lines: number, filled?: V3Ref): V3Node => stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
  text(name, 'caption', { lines }),
  icon(glyph, undefined, 14, filled),
)

/**
 * The 2×1 and 2×2 layouts. `reading` gets the footprint's reading, small at 2×1 and large at 2×2. `filled` takes the
 * icon's filled form while it holds, as v2 does on a lit tile.
 */
export const readoutLayouts = (name: V3Ref, glyph: V3Ref, reading: (size: 'small' | 'large' | 'fill') => V3Node, filled?: V3Ref, spread = false) => ({
  // A reading trimmed to its figures (`spread`, Readout) sits on the foot of the tile with the caption at its top, as v2's
  // figures do; that also fits a short tile at 75% zoom. A word (Status) stays centred under the caption. One-row tiles
  // from 2 to 4 wide share it (doc 36).
  '2x1..4x1': stack({ axis: 'vertical', align: 'stretch', justify: spread ? 'between' : 'center', gap: 3, fill: true }, heading(name, glyph, 1, filled), reading('small')),
  '2x2': stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true }, heading(name, glyph, 2, filled), reading('large')),
  // Bigger tiles (3×2 to 6×4): the reading grows to fill what's under the caption, from its 2×2 size.
  '3x2..6x4': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 4, fill: true }, heading(name, glyph, 2, filled), reading('fill')),
})

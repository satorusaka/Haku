// The split stepper look (ADR-032 display additions): the caption sits over the value, the value is centred on the tile's
// horizontal divider, which breaks around it, and the two controls sit at one edge (+ above −, or chevron up above
// chevron down). This draws the face only; the control's halves stay the touch targets. Geometry is from the Haku DS
// board "Catalog · Climate", scaled with the cell pitch in style.css.
import type { ReactNode } from 'react'

export type SplitControls = 'leading' | 'trailing'

export function SplitFace({ caption, controls = 'trailing', children }: { caption?: string; controls?: SplitControls; children: ReactNode }) {
  return <div className="hd2-split" data-controls={controls} aria-hidden>
    <span className="hd2-split-rule" data-side="before" />
    <div className="hd2-split-readout">
      {caption !== undefined && <span className="hd2-split-caption">{caption}</span>}
      {children}
    </div>
    <span className="hd2-split-rule" data-side="after" />
  </div>
}

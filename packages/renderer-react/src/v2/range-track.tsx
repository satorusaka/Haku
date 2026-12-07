// The inline range visual (HAK-159, Haku DS "Slider study"): a groove for values you set and a bar for values you
// mostly read. It draws only; the control around it owns the gesture, the value and the accessibility.
import type { CSSProperties } from 'react'

/** `groove` (E3): a recessed groove with a secondary fill and an edge line. `bar` (B): a thin bar with no knob. */
export type RangeStyle = 'groove' | 'bar'
/** `active` while a finger is on it; `unknown` when the device hasn't reported a value; `disabled` when it takes no input. */
export type RangeState = 'rest' | 'active' | 'unknown' | 'disabled'

export interface RangeTrackProps {
  /** How far along the level is, from 0 to 1. */
  fraction: number
  style: RangeStyle
  axis?: 'horizontal' | 'vertical'
  state?: RangeState
  /** Shown beside the edge line while dragging a groove. */
  label?: string
  /** A CSS gradient that paints the groove (a light's warmth): the edge line marks the value and there is no fill. */
  gradient?: string
}

/**
 * Levels use the content colour, never the key colour: key stays for lit and on states (ADR-032). A vertical track
 * fills from the bottom, and a horizontal one from the inline start, so RTL fills from the right.
 */
export function RangeTrack({ fraction, style, axis = 'horizontal', state = 'rest', label, gradient }: RangeTrackProps) {
  const level = state === 'unknown' ? 0 : Math.min(1, Math.max(0, fraction))
  // Near the far end the label moves to the near side of the edge, so it stays inside the track.
  const side = level > 0.75 ? 'before' : 'after'
  return <span className="hd2-range-track" data-style={style} data-axis={axis} data-state={state} data-gradient={gradient ? '' : undefined} aria-hidden="true"
    style={{ '--hd2-range-level': `${round(level * 100)}%`, ...(gradient ? { '--hd2-range-gradient': gradient } : {}) } as CSSProperties}>
    <span className="hd2-range-fill" />
    {style === 'groove' && state !== 'unknown' && <span className="hd2-range-edge" />}
    {style === 'groove' && label !== undefined && state === 'active' && <span className="hd2-range-value" data-side={side}>{label}</span>}
  </span>
}

const round = (value: number) => Math.round(value * 100) / 100

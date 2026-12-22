/** The PIN page's natural sizes in CSS px at 100%, both arrangements of pin-pad.tsx. */
const stacked = { width: 256, height: 480 }
const besideKeypad = { width: 528, height: 324 }
/** Kept clear around the pad: the page's edges, and the toolbar at the bottom, which follows the display zoom. */
export const pinEdge = 16
export const pinToolbar = 88

/**
 * How the PIN page fits a screen: at the display zoom when there's room, else as large as fits. The keypad sits
 * beside the title when that lets it be larger, as on short, wide screens.
 */
export function pinLayout(bounds: { width: number; height: number }, zoom: number) {
  const width = bounds.width - 2 * pinEdge
  const height = bounds.height - pinEdge - pinToolbar * zoom
  const fit = (size: { width: number; height: number }) => Math.min(zoom, width / size.width, height / size.height)
  const beside = fit(besideKeypad) > fit(stacked)
  return { beside, scale: Math.max(0.4, beside ? fit(besideKeypad) : fit(stacked)) }
}

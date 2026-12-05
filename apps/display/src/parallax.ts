// Page-background parallax: while pages move, a page's own image or shader background stays behind the track, moving a
// quarter as far as its page (24 px at most) and fading as its page leaves, so the backgrounds blend with the swipe
// instead of sliding with it. Nothing is scaled, so crop and focus never change; at rest every layer is back at 0.

/** The most a page background moves. */
export const parallaxLimitPx = 24

/** A page background's place while its pane is `offsetPx` from centre (negative: to the left). Null means no parallax. */
export function parallax({ offsetPx, width, lowPower }: { offsetPx: number; width: number; lowPower: boolean }): { x: number; opacity: number } | null {
  if (lowPower) return null
  const x = Math.max(-parallaxLimitPx, Math.min(parallaxLimitPx, offsetPx * 0.25))
  return { x: x === 0 ? 0 : x, opacity: 1 - Math.min(1, Math.abs(offsetPx) / Math.max(1, width)) }
}

/** Whether a page background blends with parallax: an image or a shader. A solid colour slides with its page. */
export function blends(background: { type: string } | null | undefined) {
  return background?.type === 'image' || background?.type === 'shader'
}

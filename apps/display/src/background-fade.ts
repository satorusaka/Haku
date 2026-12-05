// Page-background fades: while pages move, a page's own image or shader background stays in place behind the track and
// fades in as its page comes in, over the background before it, instead of sliding in from the side. Nothing moves or
// scales, so crop, focus and dim are as at rest.

/** How much of a page's own background shows while its page is `offsetPx` from centre: 1 at rest, 0 a page away. */
export function fade({ offsetPx, width }: { offsetPx: number; width: number }) {
  return 1 - Math.min(1, Math.abs(offsetPx) / Math.max(1, width))
}

/** Whether a page background fades: an image or a shader. A solid colour slides with its page. */
export function blends(background: { type: string } | null | undefined) {
  return background?.type === 'image' || background?.type === 'shader'
}

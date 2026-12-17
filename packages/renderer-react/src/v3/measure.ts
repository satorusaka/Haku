/**
 * How much CSS transforms on the tile or its ancestors scale it on screen, such as Studio's canvas zoom or a scaled
 * catalog thumbnail. 1 on a display, where nothing transforms the tile, and where layout isn't available (jsdom).
 */
export function screenScale(element: Element): number {
  const tile = element.closest<HTMLElement>('.hv3') ?? element as HTMLElement
  const width = tile.offsetWidth
  if (!width) return 1
  const scale = tile.getBoundingClientRect().width / width
  return Number.isFinite(scale) && scale > 0 ? scale : 1
}

/**
 * An element's box in the tile's own CSS px: getBoundingClientRect without the transforms above it. Fitting reads boxes
 * this way so a tile picks the same layout at every zoom it is shown at (HAK-361): scaling only draws it smaller or
 * larger, it never refits.
 */
export function layoutRect(element: Element, scale = screenScale(element)): DOMRect {
  const rect = element.getBoundingClientRect()
  return scale === 1 ? rect : new DOMRect(rect.x / scale, rect.y / scale, rect.width / scale, rect.height / scale)
}

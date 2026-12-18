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

/**
 * Call `refit` when `element` changes size. A ResizeObserver reports every element once as soon as it is observed, and
 * the fitting hooks have just measured at that size, so that first report is skipped when the box is still the size it
 * was here: it ran the whole fit a second time on every render. Returns the disconnect.
 */
export function observeResize(element: Element, refit: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {}
  const start = element.getBoundingClientRect()
  let first = true
  const observer = new ResizeObserver(entries => {
    if (first) {
      first = false
      const size = entries.at(-1)?.borderBoxSize?.[0]
      if (size && Math.abs(size.inlineSize - start.width) < 0.5 && Math.abs(size.blockSize - start.height) < 0.5) return
    }
    refit()
  })
  observer.observe(element, { box: 'border-box' })
  return () => observer.disconnect()
}

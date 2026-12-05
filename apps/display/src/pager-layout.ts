/** A page kept mounted in the pager: slot 0 is on screen, ±1 either side, null parked off the window. */
export type PaneSlot = { view: string; slot: number | null }

/**
 * The pages the pager keeps mounted, so their widgets, loaded covers and state survive a swipe: the current page, its
 * neighbours, the page sliding out (on the side it leaves from, in place of that neighbour), and Home, parked, so a jump
 * Home from anywhere finds it already drawn. A view that is no longer in `order` is dropped.
 */
export function paneWindow({ order, position, outgoing, home }: {
  order: string[]; position: number; outgoing?: { view: string; step: 1 | -1 }; home?: string
}): PaneSlot[] {
  const current = order[position]
  if (current === undefined) return []
  const panes: PaneSlot[] = [{ view: current, slot: 0 }]
  const taken = new Set([current])
  const leaving = outgoing && outgoing.view !== current && order.includes(outgoing.view) ? outgoing : undefined
  for (const slot of [-1, 1] as const) {
    const view = leaving && slot === -leaving.step ? leaving.view : order[position + slot]
    if (view === undefined || taken.has(view)) continue
    panes.push({ view, slot })
    taken.add(view)
  }
  if (home !== undefined && !taken.has(home) && order.includes(home)) panes.push({ view: home, slot: null })
  return panes
}

/** A page kept mounted in the pager: slot 0 is on screen, ±1 either side, null parked off the window. */
export type PaneSlot = { view: string; slot: number | null }

/** A page still sliding out, and its slot relative to the current page. */
export type Outgoing = { view: string; slot: number }

/**
 * The pages the pager keeps mounted, so their widgets, loaded covers and state survive a swipe: the current page, its
 * neighbours, the pages sliding out (where they are on the track, in place of a neighbour, so a second swipe before
 * the first settles uncovers nothing), and Home, parked, so a jump Home from anywhere finds it already drawn. A view
 * that is no longer in `order` is dropped.
 */
export function paneWindow({ order, position, outgoing = [], home }: {
  order: string[]; position: number; outgoing?: Outgoing[]; home?: string
}): PaneSlot[] {
  const current = order[position]
  if (current === undefined) return []
  const panes: PaneSlot[] = [{ view: current, slot: 0 }]
  const taken = new Set([current])
  const slots = new Set([0])
  for (const { view, slot } of outgoing) {
    if (taken.has(view) || slots.has(slot) || !order.includes(view)) continue
    panes.push({ view, slot })
    taken.add(view)
    slots.add(slot)
  }
  for (const slot of [-1, 1] as const) {
    const view = order[position + slot]
    if (slots.has(slot) || view === undefined || taken.has(view)) continue
    panes.push({ view, slot })
    taken.add(view)
  }
  if (home !== undefined && !taken.has(home) && order.includes(home)) panes.push({ view: home, slot: null })
  return panes
}

/** A page kept mounted in the pager: slot 0 is on screen, ±1 either side, null parked off the window. */
export type PaneSlot = { view: string; slot: number | null }

/**
 * The pages the pager keeps mounted, so their widgets, loaded covers and state survive a swipe: the current page, its
 * neighbours, and Home, parked, so a jump Home from anywhere finds it already drawn. A view that is no longer in
 * `order` is dropped.
 */
export function paneWindow({ order, position, home }: { order: string[]; position: number; home?: string }): PaneSlot[] {
  const current = order[position]
  if (current === undefined) return []
  const panes: PaneSlot[] = [{ view: current, slot: 0 }]
  const taken = new Set([current])
  for (const slot of [-1, 1] as const) {
    const view = order[position + slot]
    if (view === undefined || taken.has(view)) continue
    panes.push({ view, slot })
    taken.add(view)
  }
  if (home !== undefined && !taken.has(home) && order.includes(home)) panes.push({ view: home, slot: null })
  return panes
}

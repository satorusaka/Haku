import { gridFits, gridRect, overlaps, pageProfile, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import { orderedPages } from "@/features/displays/page-order"
import type { DraftWidget, EditorDraft, EditorPage, GridPlacement, Point } from "./model"
import { pageOrigins, removePage } from "./model"

export type Footprint = Pick<GridPlacement, "cols" | "rows">
/** Where a widget goes: a page cell, or a point off the pages, optionally at a new size. */
export type Target = { pageId: string; placement: GridPlacement } | { parking: Point; size?: Footprint }
export type WidgetMove = { id: string; target: Target }
export const lightFootprint = { cols: 2, rows: 2 }
const directions = ["landscape", "portrait"] as const

export function findWidget(configuration: V1Configuration, id: string) {
  for (const page of configuration.pages) {
    const widget = page.widgets.find(item => item.id === id)
    if (widget) return { page, widget }
  }
}

export function findPlacement(page: EditorPage, orientation: Orientation, instanceId: string) {
  // A Full Page page's widget fills the screen (doc 29): placed at 0×0 in every orientation the page has.
  if (page.fullPage?.instanceId === instanceId) return page.layouts[orientation] ? { instanceId, col: 0, row: 0, cols: 0, rows: 0 } : undefined
  return page.layouts[orientation]?.placements.find(item => item.instanceId === instanceId)
}

/** The size a parked widget remembers, when it is still one the widget offers. */
export function parkedFootprint(parking: EditorDraft["parking"], orientation: Orientation, instanceId: string, footprints: Footprint[]) {
  const parked = parking.find(item => item.orientation === orientation && item.instanceId === instanceId)
  return parked?.cols && parked.rows && footprints.some(size => size.cols === parked.cols && size.rows === parked.rows)
    ? { cols: parked.cols, rows: parked.rows } : undefined
}

function replacePlacement(page: EditorPage, orientation: Orientation, id: string, next?: GridPlacement) {
  const placements = (page.layouts[orientation]?.placements ?? []).filter(item => item.instanceId !== id)
  if (next) placements.push(next)
  page.layouts[orientation] = { type: "grid", placements }
}

export function firstFree(profile: GridProfile, placements: GridPlacement[], id: string, size: Footprint) {
  for (let row = 0; row <= profile.rows - size.rows; row++) {
    for (let col = 0; col <= profile.cols - size.cols; col++) {
      const candidate = { instanceId: id, col, row, ...size }
      if (!placements.some(other => overlaps(candidate, other))) return candidate
    }
  }
}

export function placementIssue(configuration: V1Configuration, orientation: Orientation, moves: WidgetMove[]) {
  if (!configuration.profiles[orientation]) return "This orientation has no grid."
  const ids = new Set(moves.map(move => move.id))
  const pending = new Map<string, GridPlacement[]>()
  for (const { target } of moves) {
    if ("parking" in target) continue
    const page = configuration.pages.find(item => item.id === target.pageId)
    // Each page has its own grid when it sets its own zoom.
    const profile = page && pageProfile(configuration, page, orientation)
    if (!page || !profile || !gridFits(profile, target.placement)) return "Outside the page"
    if (page.fullPage) return "A Full Page page holds only its own widget"
    const occupied = pending.get(page.id) ?? page.layouts[orientation]?.placements.filter(item => !ids.has(item.instanceId)) ?? []
    const blockedBy = occupied.find(item => overlaps(target.placement, item))
    if (blockedBy) {
      const label = findWidget(configuration, blockedBy.instanceId)?.widget.settings.label
      return typeof label === "string" ? `Overlaps ${label}` : "Widgets overlap"
    }
    occupied.push(target.placement)
    pending.set(page.id, occupied)
  }
}

/** Space between unplaced widgets, and between a page and the first row of them. */
const parkingGap = 32
const parkingTop = 64

/**
 * Spots for a page's unplaced widgets: rows under the page, left to right, wrapping at the page's width, each spot as
 * wide as its widget. `sizes` is the size of each unplaced widget in order.
 */
export function parkingSpots(configuration: V1Configuration, pageId: string, orientation: Orientation, sizes: Footprint[]): Point[] {
  const page = configuration.pages.find(item => item.id === pageId)
  const profile = page ? pageProfile(configuration, page, orientation) : configuration.profiles[orientation]
  if (!profile) return sizes.map(() => ({ x: 0, y: 0 }))
  const home = pageOrigins(configuration, profile).get(pageId) ?? { x: 0, y: 0 }
  const left = home.x
  let x = left
  let y = home.y + profile.heightCssPx + parkingTop
  let rowHeight = 0
  return sizes.map(size => {
    const { width, height } = gridRect(profile, { col: 0, row: 0, ...size })
    if (x > left && x + width > left + profile.widthCssPx) {
      x = left
      y += rowHeight + parkingGap
      rowHeight = 0
    }
    const spot = { x, y }
    x += width + parkingGap
    rowHeight = Math.max(rowHeight, height)
    return spot
  })
}

/** The widgets on a page with no placement in an orientation, in page order. */
export function unplacedWidgets(page: EditorPage, orientation: Orientation) {
  if (page.fullPage) return []
  const placed = new Set(page.layouts[orientation]?.placements.map(item => item.instanceId))
  return page.widgets.filter(widget => !placed.has(widget.id))
}

/** The spot after a page's unplaced widgets, for one more of `size`. `sizeOf` is each unplaced widget's size. */
export function nextParkingSpot(draft: EditorDraft, page: EditorPage, orientation: Orientation, size: Footprint, sizeOf: (widget: DraftWidget) => Footprint) {
  const sizes = unplacedWidgets(page, orientation).map(sizeOf)
  return parkingSpots(draft.configuration, page.id, orientation, [...sizes, size]).at(-1)!
}

export function moveWidgets(draft: EditorDraft, orientation: Orientation, moves: WidgetMove[]) {
  if (placementIssue(draft.configuration, orientation, moves)) return draft
  const next = structuredClone(draft)
  const moving = moves.flatMap(move => {
    const source = findWidget(next.configuration, move.id)
    return source ? [{ ...move, ...source }] : []
  })

  // Remove moving placements before inserting any of them. A group can reuse its own cells.
  const previous = new Map(moving.map(({ id, page }) => [id, page.layouts]))
  for (const { id, page, target } of moving) {
    const switchingPage = "pageId" in target && target.pageId !== page.id
    if (switchingPage) page.widgets = page.widgets.filter(widget => widget.id !== id)
    for (const direction of directions) {
      if ((direction === orientation || switchingPage) && next.configuration.profiles[direction] && page.layouts[direction]) {
        page.layouts = { ...page.layouts }
        replacePlacement(page, direction, id)
      }
    }
  }

  for (const { id, page, widget, target } of moving) {
    const parked = next.parking.find(item => item.instanceId === id && item.orientation === orientation)
    next.parking = next.parking.filter(item => item !== parked)
    if ("parking" in target) {
      const { x, y } = target.parking
      // An unplaced widget keeps the size it had on the page, or the size it was parked with, unless resized.
      const placed = previous.get(id)?.[orientation]?.placements.find(item => item.instanceId === id)
      const size = target.size ?? placed ?? (parked?.cols && parked.rows ? parked : undefined)
      next.parking.push({ x: Math.round(Math.max(-100000, Math.min(100000, x))),
        y: Math.round(Math.max(-100000, Math.min(100000, y))), instanceId: id, orientation, ...(size ? { cols: size.cols, rows: size.rows } : {}) })
      continue
    }
    const destination = next.configuration.pages.find(item => item.id === target.pageId)!
    replacePlacement(destination, orientation, id, target.placement)
    if (destination === page) continue
    destination.widgets.push(widget)
    next.parking = next.parking.filter(item => item.instanceId !== id)
    for (const other of directions) {
      const grid = pageProfile(next.configuration, destination, other)
      if (other === orientation || !grid) continue
      const prior = previous.get(id)?.[other]?.placements.find(item => item.instanceId === id)
      const occupied = destination.layouts[other]?.placements ?? []
      const fitting = prior && (gridFits(grid, prior) && !occupied.some(item => overlaps(item, prior)) ? prior :
        firstFree(grid, occupied, id, { cols: prior.cols, rows: prior.rows }))
      replacePlacement(destination, other, id, fitting)
    }
  }
  return next
}

/**
 * Adds a widget to a page in the first free spot of each orientation, at its preferred size there (else its first
 * size). A widget never shrinks to fit: where that size has no room it goes to the work board, under the page, at that size.
 * `sizeOf` is the size of each widget already unplaced, so the new one lands after them.
 */
export function insertWidget(draft: EditorDraft, pageId: string, widget: DraftWidget, sizes: Footprint[], preferred: Partial<Record<Orientation, Footprint>> = {},
  sizeOf: (widget: DraftWidget, orientation: Orientation) => Footprint = () => lightFootprint) {
  const next = structuredClone(draft)
  const page = next.configuration.pages.find(item => item.id === pageId) ?? orderedPages(next.configuration)[0]
  // Nothing else goes on a Full Page page.
  if (!page || page.fullPage || !sizes.length || next.configuration.pages.reduce((sum, item) => sum + item.widgets.length, 0) >= 100) return draft
  for (const direction of directions) {
    const profile = pageProfile(next.configuration, page, direction)
    if (!profile) continue
    const size = preferred[direction] ?? sizes[0]!
    const placement = firstFree(profile, page.layouts[direction]?.placements ?? [], widget.id, size)
    if (placement) replacePlacement(page, direction, widget.id, placement)
    else {
      // Widgets parked earlier in this same add are in `next.parking`, at the size they were parked with.
      const spot = nextParkingSpot(next, page, direction, size, other => {
        const parked = next.parking.find(item => item.instanceId === other.id && item.orientation === direction)
        return parked?.cols && parked.rows ? { cols: parked.cols, rows: parked.rows } : sizeOf(other, direction)
      })
      next.parking.push({ ...spot, instanceId: widget.id, orientation: direction, cols: size.cols, rows: size.rows })
      replacePlacement(page, direction, widget.id)
    }
  }
  page.widgets.push(widget)
  return next
}

export function removeWidgets(draft: EditorDraft, ids: string[]) {
  const remove = new Set(ids)
  // A Full Page (or cover) page and its widget are one thing: removing the widget removes the page.
  let trimmed = draft
  for (const page of draft.configuration.pages) {
    if (page.fullPage && remove.has(page.fullPage.instanceId)) trimmed = removePage(trimmed, page.id)
  }
  const next = structuredClone(trimmed)
  for (const page of next.configuration.pages) {
    page.widgets = page.widgets.filter(widget => !remove.has(widget.id))
    // Only the display's last page stays when its widget goes, as an empty grid page: a display always has a page.
    if (page.fullPage && remove.has(page.fullPage.instanceId)) delete page.fullPage
    for (const layout of Object.values(page.layouts)) {
      layout.placements = layout.placements.filter(placement => !remove.has(placement.instanceId))
    }
  }
  next.parking = next.parking.filter(item => !remove.has(item.instanceId))
  return next
}


export function missingLayouts(configuration: V1Configuration) {
  return configuration.pages.flatMap(page => directions.filter(direction =>
    configuration.profiles[direction] && !page.layouts[direction],
  ).map(orientation => ({ pageId: page.id, orientation })))
}

export function generateMissingLayouts(draft: EditorDraft, preferred: Footprint) {
  const next = structuredClone(draft)
  for (const { pageId, orientation } of missingLayouts(next.configuration)) {
    const page = next.configuration.pages.find(item => item.id === pageId)!
    const profile = pageProfile(next.configuration, page, orientation)!
    const alternate = orientation === "portrait" ? "landscape" : "portrait"
    const placements: GridPlacement[] = []
    for (const widget of page.widgets) {
      const previous = findPlacement(page, alternate, widget.id)
      const size = previous ? { cols: previous.cols, rows: previous.rows } : preferred
      const fit = firstFree(profile, placements, widget.id, size)
      if (fit) placements.push(fit)
    }
    page.layouts[orientation] = { type: "grid", placements }
    next.parking = next.parking.filter(point =>
      point.orientation !== orientation || !placements.some(item => item.instanceId === point.instanceId))
  }
  return next
}

import { gridFits, overlaps, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import { orderedPages } from "@/features/displays/page-order"
import type { DraftWidget, EditorDraft, EditorPage, GridPlacement, Point } from "./model"
import { pageOrigins } from "./model"

export type Footprint = Pick<GridPlacement, "cols" | "rows">
export type Target = { pageId: string; placement: GridPlacement } | { parking: Point }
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
  const profile = configuration.profiles[orientation]
  if (!profile) return "This orientation has no grid."
  const ids = new Set(moves.map(move => move.id))
  const pending = new Map<string, GridPlacement[]>()
  for (const { target } of moves) {
    if ("parking" in target) continue
    const page = configuration.pages.find(item => item.id === target.pageId)
    if (!page || !gridFits(profile, target.placement)) return "Outside the page"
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

export function defaultParking(configuration: V1Configuration, pageId: string, orientation: Orientation, index: number) {
  const profile = configuration.profiles[orientation]
  const home = profile && pageOrigins(configuration, profile).get(pageId)
  return { x: (home?.x ?? 0) + 24 + (index % 4) * 155, y: (home?.y ?? 0) + (profile?.heightCssPx ?? 0) + 64 + Math.floor(index / 4) * 160 }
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
      // An unplaced widget keeps the size it had on the page, or the size it was parked with.
      const placed = previous.get(id)?.[orientation]?.placements.find(item => item.instanceId === id)
      const size = placed ?? (parked?.cols && parked.rows ? parked : undefined)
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
      const grid = next.configuration.profiles[other]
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
 * Adds a widget to a page in the first free spot of each orientation. `preferred` puts a footprint first for an
 * orientation, so a duplicate keeps its original's size where it fits.
 */
export function insertWidget(draft: EditorDraft, pageId: string, widget: DraftWidget, sizes: Footprint[], preferred: Partial<Record<Orientation, Footprint>> = {}) {
  const next = structuredClone(draft)
  const page = next.configuration.pages.find(item => item.id === pageId) ?? orderedPages(next.configuration)[0]
  if (!page || !sizes.length || next.configuration.pages.reduce((sum, item) => sum + item.widgets.length, 0) >= 100) return draft
  page.widgets.push(widget)
  for (const direction of directions) {
    const profile = next.configuration.profiles[direction]
    if (!profile) continue
    const occupied = page.layouts[direction]?.placements ?? []
    const first = preferred[direction]
    const candidates = first ? [first, ...sizes.filter(size => size.cols !== first.cols || size.rows !== first.rows)] : sizes
    const placement = candidates.map(size => firstFree(profile, occupied, widget.id, size)).find(Boolean)
    replacePlacement(page, direction, widget.id, placement)
  }
  return next
}

export function removeWidgets(draft: EditorDraft, ids: string[]) {
  const next = structuredClone(draft)
  const remove = new Set(ids)
  for (const page of next.configuration.pages) {
    page.widgets = page.widgets.filter(widget => !remove.has(widget.id))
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
    const profile = next.configuration.profiles[orientation]!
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

import { pageProfile, type GridProfile, type Orientation } from "@haku/contracts"
import { orderedPages } from "@/features/displays/page-order"
import { addPage, type DraftWidget, type EditorDraft, type EditorPage, type GridPlacement } from "./model"
import { findPlacement, findWidget, firstFree, moveWidgets, unplacedWidgets, type Footprint, type WidgetMove } from "./placement"

/** A display holds at most this many pages (the editor's Add page limit). */
export const pageLimit = 32

/** Why a widget stayed unplaced: too big for an empty page, out of pages, or tied to its page by the other orientation. */
export type ArrangeLeft = { id: string; reason: "tooBig" | "pageLimit" | "ownPageFull" }
export type ArrangeResult = { draft: EditorDraft; placed: number; addedPages: string[]; left: ArrangeLeft[] }

const area = (size: Footprint) => size.cols * size.rows

/**
 * Auto arrange: moves every widget unplaced in `orientation` onto a page without moving or shrinking anything already
 * placed. Each widget tries its own page first, then the other pages in order starting after its own, then pages added
 * at the end (named by `newPage`). Largest widgets go first. A widget placed in the other orientation only tries its
 * own page, so that layout keeps it. A widget that moves page also gets the first free spot there in the other
 * orientation, when it has one. `sizeOf` is the size each widget shows at while unplaced.
 */
export function arrangeUnplaced(draft: EditorDraft, orientation: Orientation, sizeOf: (widget: DraftWidget, orientation: Orientation) => Footprint,
  newPage: (configuration: EditorDraft["configuration"]) => { id: string; name: string }): ArrangeResult {
  const other: Orientation = orientation === "landscape" ? "portrait" : "landscape"
  const usesOther = Boolean(draft.configuration.profiles[other])
  let configuration = draft.configuration
  if (!configuration.profiles[orientation]) return { draft, placed: 0, addedPages: [], left: [] }

  const pages = orderedPages(configuration)
  const queue = pages.flatMap((page, pageIndex) => unplacedWidgets(page, orientation).map((widget, index) => ({
    widget, page, pageIndex, index, size: sizeOf(widget, orientation),
    pinned: usesOther && Boolean(findPlacement(page, other, widget.id)),
  })))
  if (!queue.length) return { draft, placed: 0, addedPages: [], left: [] }
  queue.sort((a, b) => area(b.size) - area(a.size) || a.pageIndex - b.pageIndex || a.index - b.index)

  // Cells taken so far on each page, starting from what is placed now.
  const occupied = new Map<string, GridPlacement[]>(pages.map(page => [page.id, [...(page.layouts[orientation]?.placements ?? [])]]))
  const profiles = new Map<string, GridProfile | undefined>(pages.map(page => [page.id, pageProfile(configuration, page, orientation)]))
  const addedPages: string[] = []
  const moves: WidgetMove[] = []
  const left: ArrangeLeft[] = []

  const tryPage = (pageId: string, id: string, size: Footprint) => {
    const profile = profiles.get(pageId)
    const taken = occupied.get(pageId)!
    const placement = profile && firstFree(profile, taken, id, size)
    if (!placement) return false
    taken.push(placement)
    moves.push({ id, target: { pageId, placement } })
    return true
  }

  for (const { widget, page, pageIndex, size, pinned } of queue) {
    if (tryPage(page.id, widget.id, size)) continue
    if (pinned) { left.push({ id: widget.id, reason: "ownPageFull" }); continue }
    const others = [...pages.slice(pageIndex + 1), ...pages.slice(0, pageIndex)].map(item => item.id)
    if ([...others, ...addedPages].some(pageId => tryPage(pageId, widget.id, size))) continue
    // A new page has the display's own grid; a widget too big for it never fits.
    const blank = configuration.profiles[orientation]!
    if (size.cols > blank.cols || size.rows > blank.rows) { left.push({ id: widget.id, reason: "tooBig" }); continue }
    if (configuration.pages.length >= pageLimit) { left.push({ id: widget.id, reason: "pageLimit" }); continue }
    const { id, name } = newPage(configuration)
    configuration = addPage(configuration, id, name)
    const added = configuration.pages.find(item => item.id === id)!
    addedPages.push(id)
    occupied.set(id, [])
    profiles.set(id, pageProfile(configuration, added, orientation))
    tryPage(id, widget.id, size)
  }

  let next = moveWidgets({ ...draft, configuration }, orientation, moves)
  // A widget that moved page and is unplaced in the other orientation takes the first free spot there too.
  if (usesOther) {
    const moved = moves.filter(move => "pageId" in move.target && findWidget(draft.configuration, move.id)?.page.id !== move.target.pageId)
    const extra: { page: EditorPage; placement: GridPlacement }[] = []
    for (const { id } of moved) {
      const found = findWidget(next.configuration, id)
      const profile = found && pageProfile(next.configuration, found.page, other)
      if (!found || !profile || findPlacement(found.page, other, id)) continue
      const taken = [...(found.page.layouts[other]?.placements ?? []), ...extra.filter(item => item.page.id === found.page.id).map(item => item.placement)]
      const placement = firstFree(profile, taken, id, sizeOf(found.widget, other))
      if (placement) extra.push({ page: found.page, placement })
    }
    if (extra.length) {
      next = structuredClone(next)
      for (const { page, placement } of extra) {
        const target = next.configuration.pages.find(item => item.id === page.id)!
        target.layouts[other] = { type: "grid", placements: [...(target.layouts[other]?.placements ?? []), placement] }
      }
      const placedThere = new Set(extra.map(item => item.placement.instanceId))
      next.parking = next.parking.filter(item => item.orientation !== other || !placedThere.has(item.instanceId))
    }
  }
  return { draft: next, placed: moves.length, addedPages, left }
}

/** "Page N" for a new page: the next number after the page count that no page is named yet (as Add page does). */
export function nextPageName(configuration: EditorDraft["configuration"]) {
  const names = new Set(configuration.pages.map(page => page.name))
  let number = configuration.pages.length + 1
  while (names.has(`Page ${number}`)) number++
  return `Page ${number}`
}

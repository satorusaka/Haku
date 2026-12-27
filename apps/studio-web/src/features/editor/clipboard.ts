import { newId as randomId } from "@haku/browser"
import { useSyncExternalStore } from "react"
import type { Orientation } from "@haku/contracts"
import type { DraftWidget, EditorDraft } from "./model"
import { findPlacement, findWidget, insertWidget, type Footprint } from "./placement"

/** A copied widget and the size it had in each orientation, placed or unplaced. */
export type CopiedWidget = { widget: DraftWidget; footprints: Partial<Record<Orientation, Footprint>> }

const orientations = ["landscape", "portrait"] as const

// The widget clipboard lives for the Studio tab, so widgets copied on one display's editor paste into another's.
let copied: readonly CopiedWidget[] = []
const listeners = new Set<() => void>()

export function setCopiedWidgets(widgets: readonly CopiedWidget[]) {
  copied = widgets
  for (const listener of listeners) listener()
}

export function useCopiedWidgets() {
  return useSyncExternalStore(listener => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, () => copied)
}

/** Copies widgets with the size each has now in each orientation. Ids that aren't in the draft are left out. */
export function copyWidgets(draft: EditorDraft, ids: readonly string[]): CopiedWidget[] {
  return ids.flatMap(id => {
    const found = findWidget(draft.configuration, id)
    // A Full Page widget is its page; it isn't copied as a tile.
    if (!found || found.page.fullPage?.instanceId === id) return []
    const footprints = Object.fromEntries(orientations.flatMap(direction => {
      const placement = findPlacement(found.page, direction, id)
      if (placement) return [[direction, { cols: placement.cols, rows: placement.rows }]]
      const parked = draft.parking.find(item => item.instanceId === id && item.orientation === direction)
      return parked?.cols && parked.rows ? [[direction, { cols: parked.cols, rows: parked.rows }]] : []
    })) as CopiedWidget["footprints"]
    return [{ widget: structuredClone(found.widget), footprints }]
  })
}

/**
 * Adds copies of the copied widgets to a page, each with a new id at the size it was copied at, in its first free spot;
 * one with no room goes to the work board. Widgets this display can't show (`sizes` gives none) and any past the 100-widget limit
 * are left out. Returns the new draft and the new ids.
 */
export function pasteWidgets(draft: EditorDraft, pageId: string, widgets: readonly CopiedWidget[],
  sizes: (widget: DraftWidget) => Footprint[], sizeOf?: (widget: DraftWidget, orientation: Orientation) => Footprint,
  newId: () => string = randomId) {
  let next = draft
  const ids: string[] = []
  for (const { widget, footprints } of widgets) {
    const copy = { ...structuredClone(widget), id: newId() }
    const added = insertWidget(next, pageId, copy, sizes(widget), footprints, sizeOf)
    if (added === next) continue
    next = added
    ids.push(copy.id)
  }
  return { draft: next, ids }
}

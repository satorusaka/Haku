import type { GridProfile, Orientation, V1Configuration } from "@haku/contracts"
import { orderedPages } from "@/features/displays/page-order"

export type EditorPage = V1Configuration["pages"][number]
export type DraftWidget = EditorPage["widgets"][number]
export type GridPlacement = NonNullable<EditorPage["layouts"]["landscape"]>["placements"][number]
export type Point = { x: number; y: number }
export type ParkedPosition = Point & { instanceId: string; orientation: Orientation }
export type EditorDraft = { configuration: V1Configuration; parking: ParkedPosition[] }
export const PAGE_ORIGIN_Y = 36
// The Sketch reference scale defines the existing canvas distances and the editor's opening zoom (Haku Flows E2, N9).
export const REFERENCE_ZOOM = 0.55
const referenceZoom = REFERENCE_ZOOM
export const PAGE_BEZEL_SIZE = 8 / referenceZoom
const pageGap = 40 / referenceZoom + 2 * PAGE_BEZEL_SIZE

export const orientationLabel = { landscape: "Landscape", portrait: "Portrait" } as const

export function pageOrigins(configuration: V1Configuration, profile: GridProfile) {
  return new Map(orderedPages(configuration).map((page, index) => [
    page.id, { x: index * (profile.widthCssPx + pageGap), y: PAGE_ORIGIN_Y },
  ]))
}

export function addPage(configuration: V1Configuration, id: string, name: string): V1Configuration {
  const layouts: EditorPage["layouts"] = {}
  for (const orientation of ["landscape", "portrait"] as const) {
    if (configuration.profiles[orientation]) layouts[orientation] = { type: "grid", placements: [] }
  }
  return {
    ...configuration,
    pages: [...configuration.pages, { id, name, background: null, widgets: [], layouts }],
    pageOrder: [...orderedPages(configuration).map(page => page.id), id],
    homePageId: configuration.homePageId ?? id,
  }
}

export function reorderPage(configuration: V1Configuration, id: string, offset: -1 | 1): V1Configuration {
  const order = orderedPages(configuration).map(page => page.id)
  const index = order.indexOf(id)
  const destination = index + offset
  if (index < 0 || destination < 0 || destination >= order.length) return configuration
  order.splice(index, 1)
  order.splice(destination, 0, id)
  return { ...configuration, pageOrder: order }
}

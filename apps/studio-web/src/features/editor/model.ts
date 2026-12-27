import { newId as randomId } from "@haku/browser"
import { overlaps, pageProfile, pageZoomAvailable, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"
import { displayEventKinds, type DisplayEventKind } from "@haku/contracts/widgets"
import { orderedPages, rotationPages } from "@/features/displays/page-order"

export type EditorPage = V1Configuration["pages"][number]
export type DraftWidget = EditorPage["widgets"][number]
export type GridPlacement = NonNullable<EditorPage["layouts"]["landscape"]>["placements"][number]
export type Point = { x: number; y: number }
/** A widget's spot and size on the work board. One a refit left out has no spot until someone gives it one. */
export type ParkedPosition = Partial<Point> & { instanceId: string; orientation: Orientation; cols?: number; rows?: number }
export type EditorDraft = { configuration: V1Configuration; parking: ParkedPosition[] }
export const PAGE_ORIGIN_Y = 36
// The Sketch reference scale defines the existing canvas distances.
const referenceZoom = 0.55
export const PAGE_BEZEL_SIZE = 8 / referenceZoom
const pageGap = 40 / referenceZoom + 2 * PAGE_BEZEL_SIZE

/** Canvas space kept above a bezel for its page's label. */
export const pageLabelSpace = 36
export const pageTop = PAGE_ORIGIN_Y - PAGE_BEZEL_SIZE

/** Canvas space above the first bezel: the floating editor controls (`chrome`) plus room for page labels. */
export function pageTopInset(chrome: number) {
  return chrome + pageLabelSpace + 16
}

export const minCanvasZoom = 0.15
/** Space a fitted page keeps at each side of the canvas, as a share of its width. */
export const fitSideShare = 0.09
/** Space a fitted page keeps below it, for the canvas tools. */
export const fitBottomInset = 78

/**
 * Where the canvas opens: one page, Home unless `pageId` names another, fitted between the controls and the canvas
 * tools and never above 100%. Worked out here, without the canvas library, so the loading placeholders open the same.
 */
export function openingViewport(configuration: V1Configuration, profile: GridProfile, canvas: { width: number; height: number }, chrome: number, pageId?: string | null) {
  const origins = pageOrigins(configuration, profile)
  const origin = origins.get(pageId ?? "") ?? origins.get(configuration.homePageId ?? "") ?? { x: 0, y: PAGE_ORIGIN_Y }
  const width = profile.widthCssPx + 2 * PAGE_BEZEL_SIZE
  const height = profile.heightCssPx + 2 * PAGE_BEZEL_SIZE
  const top = pageTopInset(chrome)
  const roomX = canvas.width * (1 - 2 * fitSideShare)
  const roomY = canvas.height - top - fitBottomInset
  const zoom = Math.min(1, Math.max(minCanvasZoom, Math.min(roomX / width, roomY / height)))
  return {
    x: canvas.width / 2 - (origin.x - PAGE_BEZEL_SIZE + width / 2) * zoom,
    // A page too tall even at the smallest zoom still starts below the controls.
    y: top + Math.max(0, (roomY - height * zoom) / 2) - (origin.y - PAGE_BEZEL_SIZE) * zoom,
    zoom,
  }
}

export const orientationLabel = { landscape: "Landscape", portrait: "Portrait" } as const

export function pageOrigins(configuration: V1Configuration, profile: GridProfile) {
  return new Map(orderedPages(configuration).map((page, index) => [
    page.id, { x: index * (profile.widthCssPx + pageGap), y: PAGE_ORIGIN_Y },
  ]))
}

/** Adds an empty grid page, last in the page order or straight after `after` (doc 35's page picker). */
export function addPage(configuration: V1Configuration, id: string, name: string, after?: string): V1Configuration {
  const layouts: EditorPage["layouts"] = {}
  for (const orientation of ["landscape", "portrait"] as const) {
    if (configuration.profiles[orientation]) layouts[orientation] = { type: "grid", placements: [] }
  }
  return {
    ...configuration,
    pages: [...configuration.pages, { id, name, background: null, widgets: [], layouts }],
    pageOrder: insertAfter(rotationPages(configuration).map(page => page.id), id, after),
    homePageId: configuration.homePageId ?? id,
  }
}

function insertAfter(order: string[], id: string, after?: string) {
  const index = after ? order.indexOf(after) : -1
  return index < 0 ? [...order, id] : [...order.slice(0, index + 1), id, ...order.slice(index + 1)]
}

/** Adds a Full Page page (doc 29) whose one widget fills the screen in every orientation the display has. */
export function addFullPage(configuration: V1Configuration, id: string, name: string, widget: DraftWidget, after?: string): V1Configuration {
  const next = addPage(configuration, id, name, after)
  return { ...next, pages: next.pages.map(page => page.id === id ? { ...page, widgets: [widget], fullPage: { instanceId: widget.id } } : page) }
}

/**
 * Adds a cover page (doc 29, HAK-326): a Full Page page shown above the pages for `kind`, never in the page order or
 * Home. A display has one cover per kind, so an existing cover for the kind is replaced.
 */
export function addCoverPage(configuration: V1Configuration, id: string, kind: DisplayEventKind, widget: DraftWidget): V1Configuration {
  const layouts: EditorPage["layouts"] = {}
  for (const orientation of ["landscape", "portrait"] as const) {
    if (configuration.profiles[orientation]) layouts[orientation] = { type: "grid", placements: [] }
  }
  const page: EditorPage = { id, name: displayEventKinds[kind].title, background: null, widgets: [widget], layouts, fullPage: { instanceId: widget.id }, cover: kind }
  return { ...configuration, pages: [...configuration.pages.filter(item => item.cover !== kind), page] }
}

/** Whether widgets can be placed on a page: a grid page, not a Full Page or cover page, which its one widget fills. */
export function holdsWidgets(page: EditorPage) {
  return !page.fullPage && !page.cover
}

/**
 * The page new widgets go on with `selectedId` picked: that page if it holds widgets, else the nearest grid page before
 * it in the order, then after it. Undefined when the display has no grid page, so the caller adds one.
 */
export function widgetPageFor(configuration: V1Configuration, selectedId?: string): EditorPage | undefined {
  const order = rotationPages(configuration) as EditorPage[]
  const index = order.findIndex(page => page.id === selectedId)
  if (index < 0) return order.find(holdsWidgets)
  return [...order.slice(0, index + 1).reverse(), ...order.slice(index + 1)].find(holdsWidgets)
}

/** A page holds at most this many widgets (v1ConfigurationSchema). */
const pageWidgetLimit = 100

/**
 * Removes a page and its placed widgets from a draft. Home moves to the next page in order (or the one before it); the
 * last page can't be removed. Unplaced widgets aren't tied to a page: a widget unplaced in any orientation the display
 * uses moves to the page that takes its place in the order and keeps its spots on the canvas. `spots` gives the spots of those
 * without a parked position yet, so they stay where they were drawn. Undo restores it until the draft is published.
 */
export function removePage(draft: EditorDraft, id: string, spots: ParkedPosition[] = []): EditorDraft {
  const { configuration } = draft
  const page = configuration.pages.find(item => item.id === id)
  // A cover page is in no order and holds only its cover: it just goes.
  if (page?.cover) return { ...draft, configuration: { ...configuration, pages: configuration.pages.filter(item => item.id !== id) } }
  const order = rotationPages(configuration).map(page => page.id)
  if (!page || order.length < 2) return draft
  const remaining = order.filter(item => item !== id)
  const index = order.indexOf(id)
  const heir = remaining[Math.min(index, remaining.length - 1)]!
  // A widget unplaced in any orientation the display uses is on the work board, so it stays. Its placements go with the page.
  const used = (["landscape", "portrait"] as const).filter(direction => configuration.profiles[direction])
  // A Full Page page's widget is the page: it goes with it.
  const unplaced = (widget: DraftWidget) => page.fullPage?.instanceId !== widget.id && used.some(direction => !page.layouts[direction]?.placements.some(item => item.instanceId === widget.id))
  const room = pageWidgetLimit - (configuration.pages.find(item => item.id === heir)?.widgets.length ?? 0)
  const kept = page.widgets.filter(unplaced).slice(0, Math.max(0, room))
  const keptIds = new Set(kept.map(widget => widget.id))
  const removed = new Set(page.widgets.filter(widget => !keptIds.has(widget.id)).map(widget => widget.id))
  const parked = new Set(draft.parking.map(item => item.orientation + ":" + item.instanceId))
  return {
    configuration: {
      ...configuration,
      pages: configuration.pages.filter(item => item.id !== id)
        .map(item => item.id === heir && kept.length ? { ...item, widgets: [...item.widgets, ...kept] } : item),
      pageOrder: remaining,
      homePageId: configuration.homePageId === id ? remaining[Math.min(index, remaining.length - 1)]! : configuration.homePageId,
    },
    parking: [
      ...draft.parking.filter(item => !removed.has(item.instanceId)),
      ...spots.filter(item => keptIds.has(item.instanceId) && !parked.has(item.orientation + ":" + item.instanceId)),
    ],
  }
}

export function reorderPage(configuration: V1Configuration, id: string, offset: -1 | 1): V1Configuration {
  const order = rotationPages(configuration).map(page => page.id)
  const index = order.indexOf(id)
  const destination = index + offset
  if (index < 0 || destination < 0 || destination >= order.length) return configuration
  order.splice(index, 1)
  order.splice(destination, 0, id)
  return { ...configuration, pageOrder: order }
}

/**
 * Adds a copy of `page` to another display's configuration: new page and widget ids, the name suffixed " (copy)".
 * In each orientation the destination supports, placements that fit its grid keep their spot; the rest take the first
 * free spot on the copy at the same size, in reading order. A widget with no room left goes to the
 * destination's work board. `unplaced` counts those widgets.
 */
export function copyPageInto(destination: V1Configuration, page: EditorPage, newId: () => string = randomId): {
  configuration: V1Configuration; pageId: string; unplaced: number
} {
  const pageId = newId()
  const ids = new Map(page.widgets.map(widget => [widget.id, newId()]))
  const layouts: EditorPage["layouts"] = {}
  // A page with its own zoom keeps it where the destination's screen has a grid for it.
  const zoom = page.zoom !== undefined && pageZoomAvailable(destination, page.zoom, Boolean(page.fullPage)) ? page.zoom : undefined
  for (const orientation of ["landscape", "portrait"] as const) {
    const profile = pageProfile(destination, { zoom }, orientation)
    if (!profile) continue
    const source = (page.layouts[orientation]?.placements ?? []).map(item => ({ ...item, instanceId: ids.get(item.instanceId)! }))
    const fits = (item: GridPlacement) => item.col + item.cols <= profile.cols && item.row + item.rows <= profile.rows
    const placements = source.filter(fits)
    const moved = source.filter(item => !fits(item)).sort((a, b) => a.row - b.row || a.col - b.col)
    for (const item of moved) {
      const spot = firstFreeSpot(profile, placements, item)
      if (spot) placements.push(spot)
    }
    layouts[orientation] = { type: "grid", placements }
  }
  const unplaced = page.widgets.filter(widget => Object.values(layouts)
    .some(layout => !layout?.placements.some(item => item.instanceId === ids.get(widget.id)))).length
  const { zoom: _, cover, ...rest } = structuredClone(page)
  // A cover stays a cover where the destination has none for its event; otherwise it arrives as a Full Page page.
  const keepsCover = cover !== undefined && !destination.pages.some(item => item.cover === cover)
  const copy: EditorPage = {
    ...rest, ...(keepsCover ? { cover } : {}), ...(zoom === undefined ? {} : { zoom }), id: pageId, name: `${page.name.slice(0, 113)} (copy)`,
    widgets: page.widgets.map(widget => ({ ...structuredClone(widget), id: ids.get(widget.id)!,
      ...(widget.complications ? { complications: Object.fromEntries(Object.entries(widget.complications)
        .map(([slot, item]) => [slot, { ...structuredClone(item), id: newId() }])) } : {}) })), layouts,
    ...(page.fullPage ? { fullPage: { instanceId: ids.get(page.fullPage.instanceId)! } } : {}),
  }
  return {
    pageId,
    unplaced,
    configuration: {
      ...destination,
      pages: [...destination.pages, copy],
      pageOrder: keepsCover ? destination.pageOrder : [...rotationPages(destination).map(item => item.id), pageId],
      homePageId: keepsCover ? destination.homePageId : destination.homePageId ?? pageId,
    },
  }
}

/** The first spot, in reading order, where `item` fits the grid at its size without covering a placement. */
function firstFreeSpot(profile: GridProfile, placements: GridPlacement[], item: GridPlacement): GridPlacement | undefined {
  for (let row = 0; row <= profile.rows - item.rows; row++) {
    for (let col = 0; col <= profile.cols - item.cols; col++) {
      const candidate = { ...item, col, row }
      if (!placements.some(other => overlaps(candidate, other))) return candidate
    }
  }
}

/** The display's look on one page: a page may override the surface and rendering mode, never light or dark (ADR-027). */
export function pageStyle<T extends { surface: "solid" | "glass"; rendering: "fullColor" | "tinted" }>(display: T, page: Pick<EditorPage, "appearance">): T {
  return { ...display, surface: page.appearance?.surface ?? display.surface, rendering: page.appearance?.rendering ?? display.rendering }
}

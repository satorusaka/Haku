import type { WidgetCatalog } from "./catalog"
import type { EditorDraft } from "./model"

/** Retire the 2×1 placement while keeping the widget and its bindings in Unplaced. */
export function parkRetiredMediaSize(draft: EditorDraft, catalog: WidgetCatalog) {
  const media = [...catalog.values()].find(entry => entry.key === "haku.media")
  if (!media || media.manifest.layouts.some(layout => layout.footprint === "2x1")) return { draft, count: 0 }

  const parked = new Set<string>()
  const pages = draft.configuration.pages.map(page => {
    const ids = new Set(page.widgets.filter(widget => widget.definitionId === media.id).map(widget => widget.id))
    const layouts = { ...page.layouts }
    let changed = false
    for (const orientation of ["landscape", "portrait"] as const) {
      const layout = layouts[orientation]
      if (!layout) continue
      const placements = layout.placements.filter(item => {
        if (item.cols !== 2 || item.rows !== 1 || !ids.has(item.instanceId)) return true
        parked.add(item.instanceId)
        return false
      })
      if (placements.length !== layout.placements.length) {
        layouts[orientation] = { ...layout, placements }
        changed = true
      }
    }
    return changed ? { ...page, layouts } : page
  })
  return { draft: parked.size ? { ...draft, configuration: { ...draft.configuration, pages } } : draft, count: parked.size }
}

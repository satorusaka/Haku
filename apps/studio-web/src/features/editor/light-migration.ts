import type { CatalogEntry, WidgetCatalog } from "./catalog"
import type { EditorDraft } from "./model"

/** Built-in keys the Light widget gives way to (ADR-033). */
export const sliderKey = "haku.slider"
export const switchKey = "haku.switch"
const lightKey = "haku.light"

type Size = { cols: number; rows: number }
const key = ({ cols, rows }: Size) => `${cols}x${rows}`
/** Light sizes a Switch doesn't offer, and the Switch size each shrinks to. */
const switchSizes: Record<string, Size> = { "1x2": { cols: 1, rows: 1 }, "4x1": { cols: 2, rows: 1 }, "4x2": { cols: 2, rows: 2 } }
const sliderOnly = new Set(["1x2", "2x2", "4x1", "4x2"])

/**
 * Turns placed Light widgets into the basic controls that replace it (ADR-033). A Light shown as a level (1×2, 2×2, 4×1
 * or 4×2) becomes a Slider when its light dims; otherwise, or at 1×1 and 2×1, it becomes a Switch, shrinking to the
 * nearest Switch size. The label and resource carry over and the icon is a bulb. Returns the draft unchanged when there
 * is nothing to move or the catalog lacks the new widgets.
 */
export function migrateLights(draft: EditorDraft, catalog: WidgetCatalog, resources: readonly { id: string; capabilities: readonly string[] }[]) {
  const entries = [...catalog.values()]
  const light = entries.find(entry => entry.key === lightKey)
  const slider = entries.find(entry => entry.key === sliderKey)
  const toggle = entries.find(entry => entry.key === switchKey)
  if (!light || !slider || !toggle) return { draft, count: 0 }
  const { configuration } = draft
  const chosen = new Map<string, CatalogEntry>()
  for (const page of configuration.pages) for (const widget of page.widgets) {
    if (widget.definitionId !== light.id) continue
    const bound = typeof widget.bindings.light === "string" ? resources.find(item => item.id === widget.bindings.light) : undefined
    // An unbound Light, or one whose resource isn't listed, is assumed to dim.
    const dims = !bound || bound.capabilities.includes("control.level.v1")
    const sizes = (["landscape", "portrait"] as const).flatMap(orientation =>
      (page.layouts[orientation]?.placements ?? []).filter(item => item.instanceId === widget.id).map(key))
    const level = sizes.some(size => sliderOnly.has(size)) && !sizes.includes("1x1")
    chosen.set(widget.id, dims && level ? slider : toggle)
  }
  if (!chosen.size) return { draft, count: 0 }
  const fit = (id: string, size: Size): Size => chosen.get(id) === toggle ? switchSizes[key(size)] ?? size : size
  return {
    count: chosen.size,
    draft: {
      configuration: {
        ...configuration,
        pages: configuration.pages.map(page => ({
          ...page,
          widgets: page.widgets.map(widget => {
            const next = chosen.get(widget.id)
            if (!next) return widget
            const label = typeof widget.settings.label === "string" && widget.settings.label.trim() ? widget.settings.label : "Light"
            return { id: widget.id, definitionId: next.id, settings: { label, icon: "lightbulb" }, bindings: { control: widget.bindings.light ?? null } }
          }),
          layouts: Object.fromEntries(Object.entries(page.layouts).map(([orientation, layout]) => [orientation, layout && {
            ...layout, placements: layout.placements.map(item => chosen.has(item.instanceId) ? { ...item, ...fit(item.instanceId, item) } : item),
          }])) as typeof page.layouts,
        })),
      },
      parking: draft.parking.map(item => chosen.has(item.instanceId) && item.cols && item.rows
        ? { ...item, ...fit(item.instanceId, { cols: item.cols, rows: item.rows }) } : item),
    } satisfies EditorDraft,
  }
}

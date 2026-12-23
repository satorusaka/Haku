import type { ComplicationManifest, WidgetManifest, WidgetSlotDeclaration } from "@haku/contracts/widgets"

/** A complication a slot can hold: its package identity and what the picker shows. */
export type SlotOption = { value: string; label: string; detail: string }
/** The empty choice. Offered only for optional slots. */
export const noComplication = "none"

/**
 * The complications that fit one slot, by shape (doc 29, HAK-261): an inline slot takes inline complications, a text
 * slot text ones. Sorted by title so the inspector row and the canvas menu list them in the same order.
 */
export function slotOptions(slot: WidgetSlotDeclaration, catalog: readonly { digest: string; manifest: { kind: string } }[]): SlotOption[] {
  const fitting = catalog.flatMap(item => {
    if (item.manifest.kind !== "complication") return []
    const manifest = item.manifest as ComplicationManifest
    return slot.accepts.includes(manifest.shape as "inline" | "text")
      ? [{ value: item.digest, label: manifest.title, detail: manifest.shape === "inline" ? "Inline" : "Text" }] : []
  }).sort((a, b) => a.label.localeCompare(b.label))
  return slot.required ? fitting : [{ value: noComplication, label: "None", detail: "" }, ...fitting]
}

/** A slot's name as Studio shows it: "top" reads "Top". */
export const slotLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()

/** The slots a Full Page widget declares, in declaration order. Empty for tile widgets. */
export const slotsOf = (manifest: WidgetManifest) => Object.entries(manifest.slots ?? {})

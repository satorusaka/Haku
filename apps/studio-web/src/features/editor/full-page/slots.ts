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

/**
 * The slots a Full Page widget declares, in the order its layouts draw them. Empty for tile widgets. The declaration's
 * own order can't be used: the database keeps manifests as jsonb, which reorders an object's keys (first, third, fourth, second).
 */
export function slotsOf(manifest: Pick<WidgetManifest, "slots" | "layouts">): [string, WidgetSlotDeclaration][] {
  const drawn = new Set<string>()
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return
    if ("type" in node && node.type === "slot" && "slot" in node) drawn.add(String(node.slot))
    for (const child of Object.values(node)) walk(child)
  }
  walk(manifest.layouts)
  const place = (name: string) => drawn.has(name) ? [...drawn].indexOf(name) : drawn.size
  return Object.entries(manifest.slots ?? {}).sort(([a], [b]) => place(a) - place(b))
}

const along = {
  row: { 2: ["Left", "Right"], 3: ["Left", "Centre", "Right"], 4: ["Left", "Centre left", "Centre right", "Right"] },
  column: { 2: ["Top", "Bottom"], 3: ["Top", "Middle", "Bottom"], 4: ["Top", "Upper middle", "Lower middle", "Bottom"] },
} as Record<string, Record<number, string[]>>
/**
 * Where each place is on the page. Places in one line are named by their order in it, as the page's first layout draws
 * them; others go by their own names.
 */
export function placeNames(manifest: Pick<WidgetManifest, "slots" | "layouts">): Record<string, string> {
  const slots = slotsOf(manifest).map(([name]) => name)
  const lineOf = (node: unknown): string | undefined => {
    if (!node || typeof node !== "object") return undefined
    if ("children" in node && Array.isArray(node.children) && "type" in node && Object.hasOwn(along, String(node.type))
      && node.children.filter(child => child?.type === "slot").length === slots.length) return String(node.type)
    return Object.values(node).reduce<string | undefined>((found, child) => found ?? lineOf(child), undefined)
  }
  const names = along[lineOf(manifest.layouts) ?? ""]?.[slots.length]
  return Object.fromEntries(slots.map((slot, index) => [slot, names?.[index] ?? slotLabel(slot)]))
}

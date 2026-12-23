// Settings (doc 05) drawn with Studio's setting fields (ADR-035). A choice may hold numbers, such as Readout's
// Decimals (-1 = Auto); the field works in strings, so its value maps back to the option's own value on change. A list or
// optionIcons setting (HAK-352) reads an input field by ref, such as `control.modes`; the fields read it as v2's source.
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { calendarColors, type WidgetDrawer, type WidgetManifest, type WidgetRef, type WidgetSetting } from "@haku/contracts/widgets"
import { calendarColorNames } from "@/features/integrations/calendar-color"

/** An input field ref as v2's choice source: `control.modes` is the `modes` field of the `control` input. */
export function optionSource(ref: WidgetRef): { input: string; field: string } {
  const [input = "", ...field] = ref.ref.split(".")
  return { input, field: field.join(".") }
}

/** The field declaration for a setting. */
export function fieldDeclaration(setting: WidgetSetting): V2SettingDeclaration {
  switch (setting.kind) {
    case "choice": return { kind: "choice", label: setting.label, default: String(setting.default),
      choices: setting.options.map(option => ({ value: String(option.value), label: option.label })) }
    case "number": return { kind: "number", label: setting.label, default: setting.default, min: setting.min, max: setting.max, step: setting.step }
    case "list": return { kind: "list", label: setting.label, default: setting.default, max: setting.max,
      of: { choices: Array.isArray(setting.options) ? setting.options : { from: optionSource(setting.options) } },
      ...(setting.offeredBy ? { offeredBy: optionSource(setting.offeredBy) } : {}), ...(setting.names ? { names: setting.names } : {}) }
    case "optionIcons": return { kind: "optionIcons", label: setting.label, default: setting.default, of: { choices: { from: optionSource(setting.options) } } }
    // P-HAK-18: the widget's colour, the household's key colour or a categorical colour, picked from a menu.
    case "color": return { kind: "choice", label: setting.label, default: setting.default,
      choices: [{ value: "key", label: "Household" }, ...calendarColors.map(color => ({ value: color, label: calendarColorNames[color] }))] }
    default: return setting as V2SettingDeclaration
  }
}

/** A setting's current value as its field shows it. */
export function fieldValue(setting: WidgetSetting, value: unknown): V2SettingValue {
  const current = value === undefined ? setting.default : value
  return setting.kind === "choice" ? String(current) : current as V2SettingValue
}

/** The value a field's change stores: a choice's own option value (a number stays a number). */
export function settingValue(setting: WidgetSetting, next: V2SettingValue): V2SettingValue {
  if (setting.kind !== "choice") return next
  return setting.options.find(option => String(option.value) === next)?.value ?? setting.default
}

/** Each setting's declared default. */
export const settingDefaults = (settings: Record<string, WidgetSetting>): Record<string, V2SettingValue> =>
  Object.fromEntries(Object.entries(settings).map(([name, setting]) => [name, setting.default]))

/**
 * The settings that do something where the widget is placed. One that only the other kind of layout reads, tile or Full
 * Page, is left out, so a widget can have one of each under the same name (HAK-548).
 */
export function placedSettings(manifest: Pick<WidgetManifest, "layouts" | "settings">, fullPage: boolean) {
  const read = (page: boolean) => JSON.stringify(manifest.layouts.filter(layout => (layout.footprint === "page") === page))
  const here = read(fullPage), elsewhere = read(!fullPage)
  return Object.entries(manifest.settings).filter(([name]) => {
    const ref = `"$settings.${name}"`
    return here.includes(ref) || !elsewhere.includes(ref)
  })
}

/** The input a list or optionIcons setting takes its options from, if any: binding another resource resets it. */
export function settingInput(setting: WidgetSetting): string | undefined {
  if (setting.kind === "optionIcons") return optionSource(setting.options).input
  if (setting.kind === "list" && !Array.isArray(setting.options)) return optionSource(setting.options).input
  return undefined
}

/**
 * Per optionIcons setting, the icons the widget draws for options before the Owner picks any: the author's `icons` on
 * each choice (tile or drawer row) whose `owner.icons` reads that setting. The picker shows them as the default.
 */
export function builtInIcons(manifest: Pick<WidgetManifest, "layouts" | "drawer">): Record<string, Record<string, string>> {
  const found: Record<string, Record<string, string>> = {}
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node || typeof node !== "object") return
    const record = node as Record<string, unknown>
    const owner = record.owner as { icons?: WidgetRef } | undefined
    const name = owner?.icons?.ref.startsWith("$settings.") ? owner.icons.ref.slice("$settings.".length) : undefined
    if ((record.type === "choice" || record.kind === "choice") && name && record.icons && typeof record.icons === "object")
      found[name] = { ...found[name], ...(record.icons as Record<string, string>) }
    Object.values(record).forEach(visit)
  }
  visit(manifest.layouts)
  visit((manifest.drawer as WidgetDrawer | undefined)?.sections)
  return found
}

// v3 settings (doc 05) drawn with Studio's setting fields (ADR-035). A v3 choice may hold numbers, such as Readout's
// Decimals (-1 = Auto); the field works in strings, so its value maps back to the option's own value on change.
import type { V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import type { V3Setting } from "@haku/contracts/v3"

/** The field declaration for a v3 setting. */
export function fieldDeclaration(setting: V3Setting): V2SettingDeclaration {
  switch (setting.kind) {
    case "choice": return { kind: "choice", label: setting.label, default: String(setting.default),
      choices: setting.options.map(option => ({ value: String(option.value), label: option.label })) }
    case "number": return { kind: "number", label: setting.label, default: setting.default, min: setting.min, max: setting.max, step: setting.step }
    default: return setting as V2SettingDeclaration
  }
}

/** A setting's current value as its field shows it. */
export function fieldValue(setting: V3Setting, value: unknown): V2SettingValue {
  const current = value === undefined ? setting.default : value
  return setting.kind === "choice" ? String(current) : current as V2SettingValue
}

/** The value a field's change stores: a choice's own option value (a number stays a number). */
export function settingValue(setting: V3Setting, next: V2SettingValue): V2SettingValue {
  if (setting.kind !== "choice") return next
  return setting.options.find(option => String(option.value) === next)?.value ?? setting.default
}

/** Each setting's declared default. */
export const settingDefaults = (settings: Record<string, V3Setting>): Record<string, V2SettingValue> =>
  Object.fromEntries(Object.entries(settings).map(([name, setting]) => [name, setting.default]))

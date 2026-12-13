import type { V1ExtensionAdapterSetting } from "@haku/contracts"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

/** What the server says is stored for each setting: a plain value, or only whether a secret one is set. */
export type SavedAdapterSettings = Record<string, { set: boolean } | { value: string | null }>

const invalidText = (value: string) => /[\p{Cc}\p{Cs}]/u.test(value)

/** The stored value or secret this field can keep when left empty. Secrets are only kept at the same address. */
function keeps(setting: V1ExtensionAdapterSetting, saved: SavedAdapterSettings | undefined, moved: boolean) {
  const stored = saved?.[setting.key]
  if (!stored || moved) return false
  return "set" in stored ? stored.set : Boolean(stored.value)
}

/** The first setting the Owner still has to fix, or undefined when every value can be sent. */
export function invalidAdapterSetting(declared: readonly V1ExtensionAdapterSetting[], values: Record<string, string>, saved?: SavedAdapterSettings, moved = false) {
  return declared.find(setting => {
    const value = (values[setting.key] ?? "").trim()
    if (!value) return setting.required && !keeps(setting, saved, moved)
    return value.length > setting.maxLength || invalidText(value)
  })
}

/** Only the values the Owner typed: the server keeps stored ones for the rest. */
export function adapterSettingsInput(declared: readonly V1ExtensionAdapterSetting[], values: Record<string, string>) {
  const entries = declared.map(setting => [setting.key, (values[setting.key] ?? "").trim()] as const).filter(([, value]) => value)
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** Starting values for an edit form: plain settings show what's stored, secrets start empty. */
export function savedAdapterValues(saved: SavedAdapterSettings | undefined) {
  return Object.fromEntries(Object.entries(saved ?? {}).flatMap(([key, stored]) => "value" in stored && stored.value ? [[key, stored.value]] : []))
}

/** The fields an extension declares for its adapter (ADR-016 amendment), such as a service's API key. */
export function AdapterSettingsFields({ declared, values, onChange, submitted, disabled, saved, moved = false }: {
  declared: readonly V1ExtensionAdapterSetting[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
  submitted: boolean
  disabled: boolean
  saved?: SavedAdapterSettings
  moved?: boolean
}) {
  const invalid = submitted ? invalidAdapterSetting(declared, values, saved, moved) : undefined
  return declared.map(setting => {
    const kept = keeps(setting, saved, moved)
    const optional = !setting.required || kept
    const failed = invalid?.key === setting.key
    return <Field key={setting.key} invalid={failed}>
      <FieldLabel>{setting.label}{optional && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
      <Input name={`adapter-setting-${setting.key}`} type={setting.secret ? "password" : "text"} value={values[setting.key] ?? ""}
        onChange={event => onChange(setting.key, event.target.value)} maxLength={setting.maxLength} autoComplete="off"
        spellCheck={false} autoCapitalize="off" disabled={disabled} required={!optional} />
      {failed ? <FieldError match>{(values[setting.key] ?? "").trim() ? `Check ${setting.label}.` : `Enter ${setting.label}.`}</FieldError>
        : setting.secret && <FieldDescription>{kept ? "Leave this empty to keep the saved one." : "Haku stores this encrypted on the server."}</FieldDescription>}
    </Field>
  })
}

import { useMutation } from "@tanstack/react-query"
import { useId } from "react"
import { adapterSettingDefault, adapterSettingType, adapterSettingValueIssue } from "@haku/contracts"
import type { V1ExtensionAdapterSetting, V1ExtensionAdapterSettingType, V1ExtensionManifest, V1IntegrationAddressTest } from "@haku/contracts"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"

/** A declared setting. Manifests stored before HAK-233 have no type, and mean text. */
export type AdapterSetting = Omit<V1ExtensionAdapterSetting, "type"> & { type?: V1ExtensionAdapterSettingType }

/** What the server says is stored for each setting: a plain value, or only whether a secret one is set. */
export type SavedAdapterSettings = Record<string, { set: boolean } | { value: string | null }>

/** The stored value or secret this field can keep when left empty. Secrets are only kept at the same address. */
function keeps(setting: AdapterSetting, saved: SavedAdapterSettings | undefined, moved: boolean) {
  const stored = saved?.[setting.key]
  if (!stored || moved) return false
  return "set" in stored ? stored.set : Boolean(stored.value)
}

/** What the field shows: what the Owner typed, or the manifest's default for a choice, number or toggle. */
const shown = (setting: AdapterSetting, values: Record<string, string>) => values[setting.key] ?? adapterSettingDefault(setting)

/** Why the setting's value can't be sent, or undefined when it can. */
function settingIssue(setting: AdapterSetting, values: Record<string, string>, saved: SavedAdapterSettings | undefined, moved: boolean) {
  const value = shown(setting, values).trim()
  if (!value) return setting.required && !keeps(setting, saved, moved) ? `Enter ${setting.label}.` : undefined
  return adapterSettingValueIssue(setting, value)
}

/** The first setting the Owner still has to fix, or undefined when every value can be sent. */
export function invalidAdapterSetting(declared: readonly AdapterSetting[], values: Record<string, string>, saved?: SavedAdapterSettings, moved = false) {
  return declared.find(setting => settingIssue(setting, values, saved, moved))
}

/** Only the values the Owner typed: the server keeps stored ones, or the defaults, for the rest. */
export function adapterSettingsInput(declared: readonly AdapterSetting[], values: Record<string, string>) {
  const entries = declared.map(setting => [setting.key, (values[setting.key] ?? "").trim()] as const).filter(([, value]) => value)
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** Starting values for an edit form: plain settings show what's stored, secrets start empty. */
export function savedAdapterValues(saved: SavedAdapterSettings | undefined) {
  return Object.fromEntries(Object.entries(saved ?? {}).flatMap(([key, stored]) => "value" in stored && stored.value ? [[key, stored.value]] : []))
}

/** Whether the extension's own code reaches this setting's address as a device, so Haku can test it. */
const testable = (setting: AdapterSetting, manifest: V1ExtensionManifest | undefined) =>
  adapterSettingType(setting) === "address" && Boolean(manifest?.runtime?.local.some(device => device.setting === setting.key))

/** The fields an extension declares for its adapter (ADR-016 amendment, HAK-233), such as a service's API key. */
export function AdapterSettingsFields({ declared, values, onChange, submitted, disabled, saved, moved = false, extension }: {
  declared: readonly AdapterSetting[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
  submitted: boolean
  disabled: boolean
  saved?: SavedAdapterSettings
  moved?: boolean
  /** The linked extension, so an address its code reaches can be tested. */
  extension?: { id: string; manifest: V1ExtensionManifest }
}) {
  const invalid = submitted ? invalidAdapterSetting(declared, values, saved, moved) : undefined
  return declared.map(setting => <SettingField key={setting.key} setting={setting} value={shown(setting, values)}
    onChange={value => onChange(setting.key, value)} disabled={disabled} kept={keeps(setting, saved, moved)}
    problem={invalid?.key === setting.key ? settingIssue(setting, values, saved, moved) : undefined}
    extensionId={extension && testable(setting, extension.manifest) ? extension.id : undefined} />)
}

export function SettingField({ setting, value, onChange, disabled, kept, problem, extensionId }: {
  setting: AdapterSetting
  value: string
  onChange: (value: string) => void
  disabled: boolean
  kept: boolean
  problem: string | undefined
  extensionId: string | undefined
}) {
  const labelId = useId()
  const type = adapterSettingType(setting)
  const optional = !setting.required || kept
  const name = `adapter-setting-${setting.key}`
  const label = <FieldLabel id={labelId}>{setting.label}{optional && type !== "toggle" && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
  const note = setting.secret ? kept ? "Leave this empty to keep the saved one." : "Haku stores this encrypted on the server." : undefined
  const description = [setting.help, note].filter(Boolean).join(" ")
  const footer = problem ? <FieldError match>{problem}</FieldError> : description && <FieldDescription>{description}</FieldDescription>

  if (type === "toggle") return <Field>
    <FieldLabel className="flex w-full justify-between gap-3">
      {setting.label}
      <Switch name={name} checked={value === "true"} onCheckedChange={checked => onChange(String(checked === true))} disabled={disabled} />
    </FieldLabel>
    {footer}
  </Field>

  if (type === "choice") {
    const options = setting.options ?? []
    const items = [...optional ? [{ value: "", label: "None" }] : [], ...options]
    return <Field invalid={Boolean(problem)}>
      {label}
      <Select items={items} value={value} onValueChange={next => onChange(next ?? "")} disabled={disabled}>
        <SelectTrigger name={name} aria-labelledby={labelId}><SelectValue placeholder="Choose…" /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {items.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectPopup>
      </Select>
      {footer}
    </Field>
  }

  if (type === "number") return <Field invalid={Boolean(problem)}>
    {label}
    <InputGroup>
      <InputGroupInput name={name} type="number" inputMode="decimal" value={value} onChange={event => onChange(event.target.value)}
        min={setting.min} max={setting.max} step={setting.step ?? "any"} disabled={disabled} required={!optional} aria-labelledby={labelId} />
      {setting.unit && <InputGroupAddon align="inline-end"><InputGroupText>{setting.unit}</InputGroupText></InputGroupAddon>}
    </InputGroup>
    {problem ? footer : <FieldDescription>{[setting.help, range(setting)].filter(Boolean).join(" ")}</FieldDescription>}
  </Field>

  const input = <Input name={name} type={setting.secret ? "password" : "text"} value={value}
    onChange={event => onChange(event.target.value)} maxLength={setting.maxLength} autoComplete="off"
    spellCheck={false} autoCapitalize="off" disabled={disabled} required={!optional} aria-labelledby={labelId}
    placeholder={type === "address" ? "192.168.1.20:8080" : undefined} inputMode={type === "address" ? "url" : undefined} />
  if (type === "address" && extensionId) return <Field invalid={Boolean(problem)}>
    {label}
    <AddressTest extensionId={extensionId} settingKey={setting.key} label={setting.label} value={value} disabled={disabled}>{input}</AddressTest>
    {footer}
  </Field>
  return <Field invalid={Boolean(problem)}>
    {label}
    {input}
    {footer}
  </Field>
}

/** "From 1 to 60." for a number with limits, so the Owner knows the range before typing. */
function range(setting: AdapterSetting) {
  if (setting.min !== undefined && setting.max !== undefined) return `From ${setting.min} to ${setting.max}.`
  if (setting.min !== undefined) return `At least ${setting.min}.`
  if (setting.max !== undefined) return `At most ${setting.max}.`
  return undefined
}

/** An address field with a Test button: Haku checks the address under its device rules and tries to connect. */
function AddressTest({ extensionId, settingKey, label, value, disabled, children }: {
  extensionId: string
  settingKey: string
  label: string
  value: string
  disabled: boolean
  children: React.ReactNode
}) {
  return <TestableAddress label={label} value={value} disabled={disabled}
    run={typed => studioApi.testIntegrationAddress({ extensionId, key: settingKey, value: typed })}>{children}</TestableAddress>
}

/** What a Test button found, as one line under the address. */
export type AddressOutcome = { ok: boolean; text: string }

export function addressOutcome(result: V1IntegrationAddressTest): AddressOutcome {
  switch (result.result) {
    case "reachable": return { ok: true, text: result.detail ? `Haku reached ${result.detail} at ${result.address}.` : `Haku reached ${result.address}.` }
    case "allowed": return { ok: true, text: "Haku can use this address. UDP can’t be tested before you save." }
    case "untrustedCertificate": return { ok: true, text: "Haku reached it. Its certificate isn’t from a public authority: you can trust it on the connection page after adding." }
    default: return { ok: false, text: result.message }
  }
}

/**
 * Any connection address with a Test button beside it (HAK-233): the Owner learns the address works before entering
 * the rest. `run` asks the server; a result only shows while the field still holds the address it tested.
 */
export function TestableAddress({ label, value, disabled, run, children }: {
  label: string
  value: string
  disabled: boolean
  run: (value: string) => Promise<AddressOutcome | V1IntegrationAddressTest>
  children: React.ReactNode
}) {
  const test = useMutation({ gcTime: 0, mutationFn: async (typed: string) => {
    const found = await run(typed)
    return "result" in found ? addressOutcome(found) : found
  } })
  const current = test.variables === value.trim()
  const outcome = current ? test.data : undefined
  const failure = current ? test.error : undefined
  return <>
    <div className="flex w-full gap-2">
      <div className="min-w-0 flex-1 *:w-full">{children}</div>
      <Button type="button" variant="outline" loading={test.isPending} disabled={disabled || !value.trim()}
        aria-label={`Test ${label}`} onClick={() => test.mutate(value.trim())}>Test</Button>
    </div>
    {outcome && <p role="status" className={`text-sm ${outcome.ok ? "text-success-foreground" : "text-destructive-foreground"}`}>{outcome.text}</p>}
    {failure && <p role="status" className="text-sm text-destructive-foreground">{problemMessage(failure)}</p>}
  </>
}

import { useMutation } from "@tanstack/react-query"
import { useId, type ReactNode } from "react"
import { connectionSettingDefault, connectionSettingType, settingProblem, visibleSettings } from "@haku/contracts"
import type { V1ExtensionConnectionSetting, V1ExtensionConnectionSettingType, V1IntegrationAddressTest, V1ShownAddressAccount } from "@haku/contracts"
import { studioApi, type IntegrationProvider } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { AddressEntry } from "./address-entry"
import { CreateKeyLink } from "./api-key"
import { ControlField, hasControl, SettingControl } from "./setting-inputs"
import type { InputSetting } from "./setting-values"

/** A declared setting. Manifests stored before HAK-233 have no type, and mean text. */
export type ConnectionSetting = Omit<V1ExtensionConnectionSetting, "type"> & { type?: V1ExtensionConnectionSettingType }

/** A sign-in in an `addresses` setting, without its password. `refused`: the server no longer takes it. */
export type SavedAddressAccount = V1ShownAddressAccount & { refused: boolean }

/** What the server says is stored for each setting: a plain value, or only whether a secret one is set. */
export type SavedConnectionSettings = Record<string, { set: boolean } | { value: string | null; accounts?: SavedAddressAccount[] }>

/** What the field shows: what the Owner typed, or the manifest's default for a choice, number or toggle. */
const shown = (setting: ConnectionSetting, values: Record<string, string>) => values[setting.key] ?? connectionSettingDefault(setting)

/** Why the setting's value can't be sent, or undefined when it can. */
const settingIssue = (setting: ConnectionSetting, values: Record<string, string>) => settingProblem(setting, shown(setting, values))

/** What connecting asks for: the required settings that show with the values so far. The rest are on the Settings tab (doc 12). */
export const neededSettings = (settings: readonly ConnectionSetting[], values: Record<string, string>) =>
  visibleSettings(settings, values).filter(setting => setting.required)

/** The first setting the Owner still has to fix, or undefined when every value can be sent. */
export function invalidConnectionSetting(declared: readonly ConnectionSetting[], values: Record<string, string>) {
  return declared.find(setting => settingIssue(setting, values))
}

/** Only the values the Owner typed: the server keeps stored ones, or the defaults, for the rest. */
export function connectionSettingsInput(declared: readonly ConnectionSetting[], values: Record<string, string>) {
  const entries = declared.map(setting => [setting.key, (values[setting.key] ?? "").trim()] as const).filter(([, value]) => value)
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** The extension to test this setting's address with, when its own code reaches it as a device. */
export const testableBy = (provider: Pick<IntegrationProvider, "extensionId" | "testableSettings"> | undefined, setting: ConnectionSetting) =>
  connectionSettingType(setting) === "address" && provider?.testableSettings.includes(setting.key) ? provider.extensionId : undefined

/** The fields an extension declares for its connection (HAK-233), such as a service's API key. */
export function ConnectionSettingsFields({ declared, values, onChange, submitted, disabled, provider, keyRefused }: {
  declared: readonly ConnectionSetting[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
  submitted: boolean
  disabled: boolean
  /** The provider, so an address its code reaches can be tested. */
  provider: Pick<IntegrationProvider, "extensionId" | "testableSettings" | "title" | "apiKey">
  /** Why the service refused the API key just sent, shown at its field. */
  keyRefused?: string
}) {
  const invalid = submitted ? invalidConnectionSetting(declared, values) : undefined
  return declared.map(setting => connectionSettingType(setting) === "addresses"
    ? <AddressEntry key={setting.key} setting={setting} extensionId={provider.extensionId} disabled={disabled}
      problem={invalid?.key === setting.key ? settingIssue(setting, values) : undefined}
      onChange={found => onChange(setting.key, found.length ? JSON.stringify(found) : "")} />
    : <SettingField key={setting.key} setting={setting} value={shown(setting, values)}
    onChange={value => onChange(setting.key, value)} disabled={disabled}
    problem={invalid?.key === setting.key ? settingIssue(setting, values) : setting.key === provider.apiKey?.setting ? keyRefused : undefined}
    after={setting.key === provider.apiKey?.setting && <CreateKeyLink provider={provider} values={values} />}
    extensionId={testableBy(provider, setting)} />)
}

export function SettingField({ setting, value, onChange, disabled, problem, extensionId, after }: {
  setting: InputSetting
  value: string
  onChange: (value: string) => void
  disabled: boolean
  problem: string | undefined
  extensionId: string | undefined
  /** Shown under a text field, such as the link that creates an API key. */
  after?: ReactNode
}) {
  const labelId = useId()
  const type = connectionSettingType(setting)
  const optional = !setting.required
  const name = `connection-setting-${setting.key}`
  const label = <FieldLabel id={labelId}>{setting.label}{optional && type !== "toggle" && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
  const note = setting.secret && !after ? "Haku stores this encrypted on the server." : undefined
  const description = [setting.help, note].filter(Boolean).join(" ")
  const footer = problem ? <FieldError match>{problem}</FieldError> : description && <FieldDescription>{description}</FieldDescription>

  if (type === "toggle") return <Field>
    <FieldLabel className="flex w-full justify-between gap-3">
      {setting.label}
      <Switch name={name} checked={value === "true"} onCheckedChange={checked => onChange(String(checked === true))} disabled={disabled} />
    </FieldLabel>
    {footer}
  </Field>

  if (hasControl(setting)) return <ControlField label={<>{setting.label}{optional && <span className="text-haku-secondary"> (optional)</span>}</>}
    footer={problem ? <p className="text-xs text-destructive-foreground">{problem}</p> : description && <p className="text-xs text-muted-foreground">{description}</p>}>
    <SettingControl setting={setting} value={value} onChange={onChange} disabled={disabled} invalid={Boolean(problem)} name={name} />
  </ControlField>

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
        min={limit(setting.min)} max={limit(setting.max)} step={setting.step ?? "any"} disabled={disabled} required={!optional} aria-labelledby={labelId} />
      {setting.unit && <InputGroupAddon align="inline-end"><InputGroupText>{setting.unit}</InputGroupText></InputGroupAddon>}
    </InputGroup>
    {problem ? footer : <FieldDescription>{[setting.help, range(setting)].filter(Boolean).join(" ")}</FieldDescription>}
  </Field>

  if (setting.multiline) return <Field invalid={Boolean(problem)}>
    {label}
    <Textarea name={name} value={value} onChange={event => onChange(event.target.value)} maxLength={setting.maxLength} disabled={disabled} required={!optional}
      aria-labelledby={labelId} placeholder={setting.placeholder} />
    {footer}
  </Field>

  const input = <Input name={name} type={setting.secret ? "password" : "text"} value={value}
    onChange={event => onChange(event.target.value)} maxLength={setting.maxLength} autoComplete="off"
    spellCheck={false} autoCapitalize="off" disabled={disabled} required={!optional} aria-labelledby={labelId}
    placeholder={setting.placeholder ?? (type === "address" ? "<device-ip>:8080" : undefined)} inputMode={type === "address" ? "url" : undefined} />
  if (type === "address" && extensionId) return <Field invalid={Boolean(problem)}>
    {label}
    <AddressTest extensionId={extensionId} settingKey={setting.key} label={setting.label} value={value} disabled={disabled}>{input}</AddressTest>
    {footer}
  </Field>
  return <Field invalid={Boolean(problem)}>
    {label}
    {input}
    {footer}
    {after}
  </Field>
}

/** A number's limit: a date has others. */
const limit = (value: InputSetting["min"]) => typeof value === "number" ? value : undefined

/** "From 1 to 60." for a number with limits, so the Owner knows the range before typing. */
function range(setting: InputSetting) {
  const min = limit(setting.min), max = limit(setting.max)
  if (min !== undefined && max !== undefined) return `From ${min} to ${max}.`
  if (min !== undefined) return `At least ${min}.`
  if (max !== undefined) return `At most ${max}.`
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
    case "reachable": return { ok: true, text: result.detail ? `Haku reached ${result.detail} at ${result.address}.` : `Something answered at ${result.address}.` }
    case "allowed": return { ok: true, text: "Haku can use this address. UDP can’t be tested before you save." }
    case "untrustedCertificate": return { ok: true, text: `Haku reached ${result.detail ?? "it"}. Its certificate isn’t from a public authority: you can trust it on the connection page after adding.` }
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

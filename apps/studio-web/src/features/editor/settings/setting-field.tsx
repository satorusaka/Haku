// One setting of a widget, drawn from its declaration (ADR-035): the kind picks the control, so nothing is guessed from
// how a layout uses the value.
import type { V2Choices, V2FixedChoice, V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { isIconName as isMaterialSymbol, type IconName } from "@haku/contracts"
import { IconPicker, materialSymbolsSite } from "./icon-picker"
import { Switch } from "@/components/ui/switch"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NumberField, NumberFieldDecrement, NumberFieldGroup, NumberFieldIncrement, NumberFieldInput } from "@/components/ui/number-field"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ListSetting } from "./list-setting"
import { OptionIconsSetting } from "./option-icons"

const hourCycles = [{ value: "auto", label: "Household" }, { value: "h23", label: "24-hour" }, { value: "h12", label: "12-hour" }] as const

/** The longest choice label a three-way segmented control shows whole in the inspector. */
export const segmentLabelMax = 10

/**
 * What a setting may need beyond its own value: the bound resources' live reports per input key (null when none has
 * reported), and which inputs are bound at all. A bound input with no report yet is waiting; an unbound one needs a resource.
 * `boundInputs` defaults to the inputs that have a report.
 */
export type SettingContext = {
  boundValues: Record<string, unknown> | null; boundInputs?: readonly string[]
  /** Per optionIcons setting, the icons the layout draws when the Owner picks none (HAK-151). */
  builtInIcons?: Record<string, Record<string, string>>
  /** An icon the bound resource's integration shows that has no Material Symbol (HAK-305), such as `mdi:ray-vertex`. */
  requestedIcon?: { name: string; integration?: string }
}

/** A dotted path into a report: "modes" or "capabilities.modes". */
export function reportedAt(report: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined, report)
}

/** Optional display metadata beside a reported option list, keyed by its original values (ADR-036). */
export function reportedOptionNames(report: unknown, field: string, kind: "labels" | "icons") {
  const metadata = reportedAt(report, [...field.split(".").slice(0, -1), kind].join("."))
  const names = new Map<string, string>()
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    for (const [option, name] of Object.entries(metadata)) {
      if (typeof name === "string" && name.trim()) names.set(option, name)
    }
  }
  return names
}

/**
 * How an option reads in Studio (ADR-036): the device's label when it reports one, otherwise its own name made readable,
 * so "fan_only" reads "Fan only" and "3d_auto" "3D auto". Saved settings still key by the original name.
 */
export function optionLabel(labels: ReadonlyMap<string, string> | null | undefined, option: string) {
  const reported = labels?.get(option)
  if (reported) return reported
  const words = option.replace(/[_-]+/g, " ").trim().replace(/\s+/g, " ")
  if (!words) return option
  const spaced = words.replace(/\b(\d+)d\b/gi, (_, digits: string) => `${digits}D`)
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export const fieldLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

/** Any Material Symbols Rounded name, for settings that name an icon (ADR-033, ADR-037). */
export const isIconName = (name: string): name is IconName => isMaterialSymbol(name)

export function SettingField({ name, declaration, value, onChange, context }: {
  name: string
  declaration: V2SettingDeclaration
  value: V2SettingValue
  onChange: (value: V2SettingValue) => void
  context: SettingContext
}) {
  const labelId = `editor-setting-${name}`
  switch (declaration.kind) {
    case "toggle": case "background": return <Field className="items-stretch">
      <FieldLabel className="flex min-h-8 w-full items-center justify-between gap-3 font-normal wrap-anywhere">
        {declaration.label}
        <Switch checked={value === true} onCheckedChange={checked => onChange(checked === true)} />
      </FieldLabel>
    </Field>
    // A segmented choice is a group of radios with its own name, so it sits outside Field, which would name each radio.
    case "hourCycle": return <div className="grid gap-1">
      <span id={labelId} className={fieldLabel}>{declaration.label}</span>
      <ChoiceSegments aria-labelledby={labelId} className="w-full" itemClassName="flex-1" options={hourCycles}
        value={value === "auto" || value === "h23" || value === "h12" ? value : null} onChange={onChange} />
    </div>
    case "icon": return <Field className="items-stretch gap-1">
      <FieldLabel id={labelId} className={fieldLabel}>{declaration.label}</FieldLabel>
      <IconPicker labelId={labelId} value={typeof value === "string" ? value : null} onChange={next => { if (next !== value) onChange(next) }} />
      {context.requestedIcon && <FieldDescription className="text-xs" data-requested-icon>
        {context.requestedIcon.integration ?? "The integration"} shows <code className="font-mono">{context.requestedIcon.name}</code> for
        this device, which has no Material Symbol. Pick the closest one.
      </FieldDescription>}
      <FieldDescription className="text-xs">
        Icons are from <a className="text-haku-primary underline underline-offset-2" href={materialSymbolsSite}
          target="_blank" rel="noreferrer">Material Symbols Rounded</a>.
      </FieldDescription>
    </Field>
    case "choice": {
      const options = choicesOf(declaration.choices, context)
      const current = typeof value === "string" ? value : null
      // Segments only while every label fits a third of the inspector; longer labels get the menu, never truncated segments.
      if (Array.isArray(declaration.choices) && options.length <= 3 && options.every(option => option.label.length <= segmentLabelMax)) return <div className="grid grid-cols-1 gap-1">
        <span id={labelId} className={`${fieldLabel} wrap-anywhere`}>{declaration.label}</span>
        <ChoiceSegments aria-labelledby={labelId} className="w-full" itemClassName="min-w-0 flex-1" value={current} onChange={onChange}
          options={options.map(option => ({ value: option.value, label: <span className="truncate">{option.label}</span>, title: option.label }))} />
      </div>
      return <Field className="items-stretch gap-1">
        <FieldLabel id={labelId} className={fieldLabel}>{declaration.label}</FieldLabel>
        <Select value={current} items={options} onValueChange={next => { if (next !== null && next !== current) onChange(next) }}>
          <SelectTrigger aria-labelledby={labelId}><SelectValue placeholder="Choose one" /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false} className="max-w-[calc(var(--anchor-width)-2px)]">
            {options.map(option => <SelectItem key={option.value} value={option.value}>
              <span className="block truncate" title={option.label}>{option.label}</span>
            </SelectItem>)}
          </SelectPopup>
        </Select>
      </Field>
    }
    case "number": return <Field className="items-stretch gap-1"><FieldLabel id={labelId} className={fieldLabel}>{declaration.label}</FieldLabel>
      {/* Saved when committed (blur, Enter or a step), clamped to the declared range; an emptied field means no value
          when the setting allows none, otherwise its default. */}
      <NumberField key={`${name}-${String(value)}`} min={declaration.min} max={declaration.max} step={declaration.step ?? 1}
        defaultValue={typeof value === "number" ? value : undefined}
        onValueCommitted={typed => {
          const next = typed === null ? (declaration.nullable ? null : declaration.default) : typed
          if (next !== value) onChange(next)
        }}>
        <NumberFieldGroup>
          <NumberFieldDecrement />
          <NumberFieldInput aria-labelledby={labelId} />
          <NumberFieldIncrement />
        </NumberFieldGroup>
      </NumberField>
    </Field>
    case "text": {
      const maxLength = declaration.maxLength ?? 512
      const commit = (raw: string) => { const next = raw === "" && declaration.nullable ? null : raw; if (next !== value) onChange(next) }
      return <Field className="items-stretch gap-1"><FieldLabel className={fieldLabel}>{declaration.label}</FieldLabel>
        {declaration.multiline
          ? <Textarea key={`${name}-${String(value)}`} maxLength={maxLength} rows={4} defaultValue={value === null ? "" : String(value)}
            onBlur={event => commit(event.target.value)} />
          : <Input key={`${name}-${String(value)}`} type="text" maxLength={maxLength} defaultValue={value === null ? "" : String(value)}
            onBlur={event => commit(event.target.value)} />}
      </Field>
    }
    case "list": return <ListSetting name={name} declaration={declaration} value={value} onChange={onChange} context={context} />
    case "optionIcons": return <OptionIconsSetting name={name} declaration={declaration} value={value} onChange={onChange} context={context} />
  }
}

/** Fixed choices as declared; choices from an input are the strings that input's bound resource reports. */
function choicesOf(choices: V2Choices, context: SettingContext): V2FixedChoice[] {
  if (Array.isArray(choices)) return choices
  const field = reportedAt(context.boundValues?.[choices.from.input], choices.from.field)
  return Array.isArray(field) ? field.filter((item): item is string => typeof item === "string").map(item => ({ value: item, label: item })) : []
}

// One setting of a widget, drawn from its declaration (ADR-035): the kind picks the control, so nothing is guessed from
// how a layout uses the value.
import type { V2Choices, V2FixedChoice, V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { displayIcons, HakuIcon } from "@haku/renderer-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup } from "@/components/ui/combobox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ListSetting } from "./list-setting"
import { OptionIconsSetting } from "./option-icons"

/**
 * What a setting may need beyond its own value: the bound resources' live reports per input key (null when none has
 * reported), and which inputs are bound at all. A bound input with no report yet is waiting; an unbound one needs a resource.
 * `boundInputs` defaults to the inputs that have a report.
 */
export type SettingContext = {
  boundValues: Record<string, unknown> | null; boundInputs?: readonly string[]
  /** Per optionIcons setting, the icons the layout draws when the Owner picks none (HAK-151). */
  builtInIcons?: Record<string, Record<string, string>>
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

export const fieldLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

/** The Haku icon set, for settings that name an icon (ADR-033). */
type IconName = keyof typeof displayIcons
const iconNames = Object.keys(displayIcons).sort() as IconName[]
export const isIconName = (name: string): name is IconName => Object.hasOwn(displayIcons, name)

/** "volume-high" → "Volume high". */
function iconLabel(name: string) {
  const words = name.replace(/-/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function SettingField({ name, declaration, value, onChange, context }: {
  name: string
  declaration: V2SettingDeclaration
  value: V2SettingValue
  onChange: (value: V2SettingValue) => void
  context: SettingContext
}) {
  const labelId = `editor-setting-${name}`
  switch (declaration.kind) {
    case "toggle": return <label className="flex items-center gap-2 wrap-anywhere">
      <Checkbox checked={value === true} onCheckedChange={checked => onChange(checked === true)} />
      {declaration.label}
    </label>
    case "hourCycle": return <div className="grid gap-1">
      <span id={labelId} className={fieldLabel}>{declaration.label}</span>
      <SegmentedControl role="group" aria-labelledby={labelId} className="w-full">
        {([["h23", "24-hour"], ["h12", "12-hour"]] as const).map(([cycle, label]) => <SegmentedControlItem key={cycle} className="flex-1"
          aria-pressed={value === cycle} data-pressed={value === cycle || undefined} onClick={() => onChange(cycle)}>{label}</SegmentedControlItem>)}
      </SegmentedControl>
    </div>
    case "icon": return <Field className="items-stretch gap-1">
      <FieldLabel id={labelId} className={fieldLabel}>{declaration.label}</FieldLabel>
      <IconPicker labelId={labelId} value={typeof value === "string" ? value : null} onChange={next => { if (next !== value) onChange(next) }} />
      <FieldDescription className="text-xs">
        Icons are from <a className="text-haku-primary underline underline-offset-2" href="https://github.com/google/material-design-icons"
          target="_blank" rel="noreferrer">Material Symbols Rounded</a>. Type to search.
      </FieldDescription>
    </Field>
    case "choice": {
      const options = choicesOf(declaration.choices, context)
      const current = typeof value === "string" ? value : null
      if (Array.isArray(declaration.choices) && options.length <= 3) return <div className="grid grid-cols-1 gap-1">
        <span id={labelId} className={`${fieldLabel} wrap-anywhere`}>{declaration.label}</span>
        <SegmentedControl role="group" aria-labelledby={labelId} className="w-full">
          {options.map(option => <SegmentedControlItem key={option.value} className="min-w-0 flex-1" aria-pressed={current === option.value}
            data-pressed={current === option.value || undefined} onClick={() => onChange(option.value)}>
            <span className="truncate" title={option.label}>{option.label}</span>
          </SegmentedControlItem>)}
        </SegmentedControl>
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
    case "number": return <Field className="items-stretch gap-1"><FieldLabel>{declaration.label}</FieldLabel>
      <Input key={`${name}-${String(value)}`} type="number" min={declaration.min} max={declaration.max} step={declaration.step}
        defaultValue={typeof value === "number" ? value : ""} onBlur={event => {
          const raw = event.target.value.trim()
          const typed = raw === "" ? (declaration.nullable ? null : declaration.default) : Number(raw)
          if (typed !== null && !Number.isFinite(typed)) return
          const next = typed === null ? null : Math.min(declaration.max ?? Infinity, Math.max(declaration.min ?? -Infinity, typed))
          if (next !== value) onChange(next)
          else event.target.value = next === null ? "" : String(next)
        }} />
    </Field>
    case "text": {
      const maxLength = declaration.maxLength ?? 512
      const commit = (raw: string) => { const next = raw === "" && declaration.nullable ? null : raw; if (next !== value) onChange(next) }
      return <Field className="items-stretch gap-1"><FieldLabel>{declaration.label}</FieldLabel>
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

/**
 * The Haku icon set, searchable by name, each shown as it draws. With `onClear`, a picked icon can be cleared back to
 * `fallback`, which the empty picker shows dimmed.
 */
export function IconPicker({ labelId, value, onChange, fallback, onClear, clearLabel }: {
  labelId: string; value: string | null; onChange: (name: string) => void
  fallback?: string; onClear?: () => void; clearLabel?: string
}) {
  const selected = value && isIconName(value) ? value : null
  const shown = fallback && isIconName(fallback) ? fallback : null
  // The dimmed icon shows which default; the word alone fits the narrowest inspector, and the description names it.
  const placeholder = onClear ? shown ? "Default" : "No icon" : "Search icons"
  return <Combobox<IconName | null> items={iconNames} value={selected} itemToStringLabel={name => name ? iconLabel(name) : ""}
    onValueChange={name => { if (name) onChange(name); else if (onClear && selected) onClear() }}>
    <ComboboxInput aria-labelledby={labelId} placeholder={placeholder} showClear={Boolean(onClear && selected)}
      aria-description={onClear && shown ? `Default icon: ${iconLabel(shown)}` : undefined}
      clearProps={clearLabel ? { "aria-label": clearLabel } : undefined}
      startAddon={selected ? <HakuIcon name={selected} className="size-4" />
        : onClear && shown ? <HakuIcon name={shown} className="size-4 text-haku-secondary" /> : undefined} />
    <ComboboxPopup>
      <ComboboxEmpty>No icons match.</ComboboxEmpty>
      <ComboboxList>
        {(name: IconName) => <ComboboxItem key={name} value={name}>
          <span className="flex items-center gap-2"><HakuIcon name={name} className="size-4" />{iconLabel(name)}</span>
        </ComboboxItem>}
      </ComboboxList>
    </ComboboxPopup>
  </Combobox>
}

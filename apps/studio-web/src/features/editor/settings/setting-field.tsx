// One setting of a widget, drawn from its declaration (ADR-035): the kind picks the control, so nothing is guessed from
// how a layout uses the value.
import type { V2Choices, V2FixedChoice, V2SettingDeclaration, V2SettingValue } from "@haku/contracts"
import { bundledIcons, HakuIcon, suggestedIcons, type BundledIconName } from "@haku/renderer-react"
import { Switch } from "@/components/ui/switch"
import { useRef, useState } from "react"
import { UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup, ComboboxTrigger } from "@/components/ui/combobox"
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

/** Material Symbols the picker offers and Studio can draw, for settings that name an icon (ADR-033, ADR-037). */
type IconName = BundledIconName
const iconNames: IconName[] = [...suggestedIcons].sort()
export const isIconName = (name: string): name is IconName => Object.hasOwn(bundledIcons, name)

/** "volume_up" → "Volume up". */
function iconLabel(name: string) {
  const words = name.replace(/_/g, " ")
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
    case "toggle": case "background": return <label className="flex min-h-8 items-center justify-between gap-3 wrap-anywhere">
      {declaration.label}
      <Switch checked={value === true} onCheckedChange={checked => onChange(checked === true)} />
    </label>
    case "hourCycle": return <div className="grid gap-1">
      <span id={labelId} className={fieldLabel}>{declaration.label}</span>
      <SegmentedControl role="group" aria-labelledby={labelId} className="w-full">
        {([["auto", "Household"], ["h23", "24-hour"], ["h12", "12-hour"]] as const).map(([cycle, label]) => <SegmentedControlItem key={cycle} className="flex-1"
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
 * The suggested Material Symbols, searchable by name, each shown as it draws. With `onClear`, a picked icon can be cleared back to
 * `fallback`, which the empty picker shows dimmed.
 */
export function IconPicker({ labelId, value, onChange, fallback, onClear, clearLabel, variant = "field" }: {
  labelId: string; value: string | null; onChange: (name: string) => void
  fallback?: string; onClear?: () => void; clearLabel?: string
  /** `compact` is a borderless button that shows only the icon, for rows in a card; the search moves into the popup. */
  variant?: "field" | "compact"
}) {
  if (variant === "compact") return <CompactIconPicker labelId={labelId} value={value} onChange={onChange} fallback={fallback} onClear={onClear} clearLabel={clearLabel} />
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

/**
 * The icon picker as a row's trailing control (H, 6 December 2026): the picked icon, the default dimmed with "Default",
 * or an empty slot. Searching and going back to the default happen in the popup.
 */
function CompactIconPicker({ labelId, value, onChange, fallback, onClear, clearLabel }: {
  labelId: string; value: string | null; onChange: (name: string) => void
  fallback?: string; onClear?: () => void; clearLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const selected = value && isIconName(value) ? value : null
  const shown = fallback && isIconName(fallback) ? fallback : null
  const description = selected ? `Icon: ${iconLabel(selected)}` : shown ? `Default icon: ${iconLabel(shown)}` : "No icon"
  return <Combobox<IconName | null> items={iconNames} value={selected} open={open} onOpenChange={setOpen}
    itemToStringLabel={name => name ? iconLabel(name) : ""}
    onValueChange={name => { if (name) onChange(name) }}>
    <ComboboxTrigger ref={trigger} aria-labelledby={labelId} aria-description={description}
      render={<Button variant="ghost" size="sm" className="shrink-0 gap-1.5 px-1.5 text-haku-secondary" />}>
      {selected ? <HakuIcon name={selected} className="size-4 text-foreground" />
        : shown ? <><HakuIcon name={shown} className="size-4 opacity-64" /><span className="font-mono text-xs">Default</span></>
        : <span aria-hidden className="size-4 rounded-sm border border-dashed border-haku-tertiary" />}
      <StudioIcon icon={UnfoldMoreIcon} className="size-4 opacity-80" aria-hidden />
    </ComboboxTrigger>
    <ComboboxPopup anchor={trigger} align="end" className="w-60">
      <div className="border-b p-1.5">
        <ComboboxInput showTrigger={false} size="sm" placeholder="Search icons" aria-label="Search icons" />
      </div>
      <ComboboxEmpty>No icons match.</ComboboxEmpty>
      <ComboboxList>
        {(name: IconName) => <ComboboxItem key={name} value={name}>
          <span className="flex items-center gap-2"><HakuIcon name={name} className="size-4" />{iconLabel(name)}</span>
        </ComboboxItem>}
      </ComboboxList>
      {/* Going back to the default sits apart from the list it would otherwise be mistaken for, and names what it restores. */}
      {onClear && selected && <div className="border-t p-1">
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-haku-secondary" aria-label={clearLabel}
          onClick={() => { onClear(); setOpen(false) }}>
          {shown ? <HakuIcon name={shown} className="size-4 opacity-64" /> : <span aria-hidden className="size-4 rounded-sm border border-dashed border-haku-tertiary" />}
          {shown ? `Use default (${iconLabel(shown)})` : "Use no icon"}
        </Button>
      </div>}
    </ComboboxPopup>
  </Combobox>
}

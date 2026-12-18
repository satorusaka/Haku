import { useId, useRef, type ReactNode } from "react"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Select as SelectPrimitive } from "@base-ui/react/select"
import { ArrowRight01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { HakuIcon } from "@haku/renderer-react"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup } from "@/components/ui/select"
import { useMediaQuery } from "@/shell/use-media-query"
import { cn } from "@/lib/utils"

// Grouped settings cards (ADR-030): a mono section label over one card of rows. A top-level row leads with an icon;
// a follow-on row (a setting that only applies because of the row above) is indented to the label, without an icon.

export function SettingsSection({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return <section aria-label={title} className="grid gap-2">
    <div className="flex items-baseline justify-between gap-3 px-0.5">
      <h3 className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">{title}</h3>
      {caption && <p className="font-mono text-xs text-haku-tertiary">{caption}</p>}
    </div>
    <div className="divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle bg-card [&>*:has(+[data-settings-sub])]:border-b-0">{children}</div>
  </section>
}

/** A row's icon: one of Studio's own, or a Material Symbols name an extension declared (doc 12). */
export type SettingsIcon = StudioGlyph | string

function RowIcon({ icon }: { icon: SettingsIcon }) {
  return typeof icon === "string"
    ? <HakuIcon name={icon} width={18} height={18} className="shrink-0 text-haku-secondary" />
    : <StudioIcon icon={icon} size={18} strokeWidth={1.5} className="shrink-0 text-haku-secondary" />
}

export function SettingsRow({ icon, label, note, children, className }: {
  icon: SettingsIcon
  label: ReactNode
  note?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return <div className={cn("flex min-h-11 items-center gap-3 px-3.5 py-2", className)}>
    <RowIcon icon={icon} />
    <div className="me-auto min-w-0">
      <p>{label}</p>
      {note && <p className="mt-0.5 text-xs text-haku-secondary">{note}</p>}
    </div>
    {children !== undefined && <div className="flex shrink-0 items-center">{children}</div>}
  </div>
}

// A follow-on row (marked data-settings-sub) draws its own divider from the label rather than the card edge, so it
// reads as part of the row above; the card drops the full-width divider of the row before it.
const insetDivider = "relative before:pointer-events-none before:absolute before:end-0 before:start-11 before:top-0 before:border-t before:border-haku-divider-subtle"

// A row that is itself the control, like iOS Settings: the whole row is the tap target, the value sits on the right in
// secondary text, and the row never wraps; a long value truncates instead.
const pressableRow = "flex min-h-11 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset data-popup-open:bg-accent/50 data-disabled:pointer-events-none data-disabled:opacity-64"

/** The leading part of a pressable row: the icon and label of a top-level row, or an indented secondary label for a
 * follow-on row (no icon), with an optional note under the label. */
function RowLead({ icon, label, labelId, note, alone }: {
  icon?: SettingsIcon; label: ReactNode; labelId?: string; note?: ReactNode; alone?: boolean
}) {
  return <>
    {icon ? <RowIcon icon={icon} /> : <span aria-hidden className="w-[18px] shrink-0" />}
    <span className={cn("min-w-0", alone ? "truncate" : "max-w-[65%] shrink-0")}>
      <span id={labelId} className={cn("block", !icon && "text-haku-secondary")}>{label}</span>
      {note && <span className="mt-0.5 block text-xs text-haku-secondary">{note}</span>}
    </span>
  </>
}

/** A pick-one setting: the whole row opens the menu, which lines up with the value. Leave out the icon for a
 * follow-on row. */
export function SettingsSelectRow<T extends string | number>({ icon, label, note, value, items, onChange, placeholder = "Choose", disabled, className }: {
  icon?: SettingsIcon
  label: string
  note?: ReactNode
  value: T | null
  items: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}) {
  const labelId = useId()
  const valueRef = useRef<HTMLSpanElement>(null)
  // The wrapper keeps Select's hidden form input out of the card's row dividers.
  return <div data-settings-sub={icon ? undefined : ""} className={icon ? undefined : insetDivider}><Select items={items as { value: T; label: string }[]} value={value} disabled={disabled}
    onValueChange={next => { if (next !== null && next !== value) onChange(next as T) }}>
    <SelectPrimitive.Trigger aria-labelledby={labelId} className={cn(pressableRow, className)}>
      <RowLead icon={icon} label={label} labelId={labelId} note={note} />
      <span ref={valueRef} className="ms-auto flex min-w-0 items-center gap-1 text-haku-secondary">
        <SelectPrimitive.Value className="truncate" placeholder={placeholder} />
        <StudioIcon icon={UnfoldMoreIcon} size={16} className="-me-1 shrink-0 opacity-80" />
      </span>
    </SelectPrimitive.Trigger>
    <SelectPopup anchor={valueRef} align="end" alignItemWithTrigger={false}>{items.map(item =>
      <SelectItem key={String(item.value)} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
  </Select></div>
}

/** A setting that opens something else (a dialog, a page): the whole row is the button, with a chevron. */
export function SettingsLinkRow({ icon, label, note, value, onClick, className }: {
  icon?: SettingsIcon
  label: string
  note?: ReactNode
  value?: ReactNode
  onClick: () => void
  className?: string
}) {
  return <button type="button" onClick={onClick} data-settings-sub={icon ? undefined : ""} className={cn(pressableRow, !icon && insetDivider, className)}>
    <RowLead icon={icon} label={label} note={note} alone={value === undefined} />
    <span className="ms-auto flex min-w-0 items-center gap-1 text-haku-secondary">
      {value !== undefined && <span className="truncate">{value}</span>}
      <StudioIcon icon={ArrowRight01Icon} size={16} className="-me-1 shrink-0 opacity-80" />
    </span>
  </button>
}

/** A short pick-one setting: a segmented control where there is room, and a picker row on a phone, where three
 * segments and a label don't fit on one line. */
export function SettingsChoiceRow<T extends string>({ icon, label, note, value, options, onChange }: {
  icon: StudioGlyph
  label: string
  note?: ReactNode
  value: T
  options: Record<T, string>
  onChange: (value: T) => void
}) {
  const phone = useMediaQuery("(width < 640px)")
  const entries = Object.entries(options) as [T, string][]
  if (phone) return <SettingsSelectRow icon={icon} label={label} note={note} value={value}
    items={entries.map(([key, text]) => ({ value: key, label: text }))} onChange={onChange} />
  return <SettingsRow icon={icon} label={label} note={note}>
    <RadioGroup aria-label={label} value={value} onValueChange={next => { if (next !== value) onChange(next as T) }}
      render={<SegmentedControl />}>
      {entries.map(([key, text]) => <Radio.Root key={key} value={key} nativeButton render={<SegmentedControlItem />}>{text}</Radio.Root>)}
    </RadioGroup>
  </SettingsRow>
}

/** A follow-on row: indented to line up with the labels above, in secondary text. */
export function SettingsSubRow({ label, children, className }: { label?: ReactNode; children?: ReactNode; className?: string }) {
  return <div data-settings-sub="" className={cn("flex min-h-10 items-center gap-3 py-1.5 ps-11 pe-3.5", insetDivider, className)}>
    {label !== undefined && <p className="me-auto min-w-0 text-haku-secondary">{label}</p>}
    {children}
  </div>
}

/** Free-form content inside a card, such as a grid of pictures. */
export function SettingsBlock({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-3.5 py-3", className)}>{children}</div>
}

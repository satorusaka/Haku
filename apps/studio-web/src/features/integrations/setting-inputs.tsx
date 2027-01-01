// The inputs an extension's settings can ask for besides plain text and numbers (HAK-842). Each one takes and gives the
// value as the text the server checks, so a setting, a list's form and the Connect dialog share them.
import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { Calendar03Icon, Cancel01Icon } from "@hugeicons/core-free-icons"
import { connectionSettingType, dateLimit, readPicked, readSettingRange } from "@haku/contracts"
import { clockTime } from "@haku/renderer-react"
import { ColorInput } from "@/components/haku/color-input"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover"
import { Slider } from "@/components/ui/slider"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroupPrimitive } from "@/components/ui/toggle-group"
import { useMediaQuery } from "@/shell/use-media-query"
import { cn } from "@/lib/utils"
import { dateText, dayOf, daysText, dayText, readTime, useSettingFormats, type InputSetting, type SettingFormats } from "./setting-values"

type ControlProps = { setting: InputSetting; value: string; onChange: (value: string) => void; disabled?: boolean; invalid?: boolean; name?: string; className?: string }

/** Whether `SettingControl` draws this setting. Text, numbers, switches, menus and lists have their own. */
export const hasControl = (setting: InputSetting) => {
  const type = connectionSettingType(setting)
  return type === "choice" ? setting.multiple === true : type === "number" ? setting.slider === true : ["date", "dateRange", "time", "timeRange", "duration", "color"].includes(type)
}
/** Whether its control needs a line of its own beside a label on a phone. */
export const isWide = (setting: InputSetting) => ["dateRange", "timeRange", "choice", "number"].includes(connectionSettingType(setting))

/** The control for a setting, with a way to empty one that may be empty. */
export function SettingControl(props: ControlProps) {
  const { setting, value, onChange, disabled } = props
  const type = connectionSettingType(setting)
  const control = type === "date" || type === "dateRange" ? <DateInput {...props} />
    : type === "time" ? <TimeInput {...props} label={setting.label} />
      : type === "timeRange" ? <TimeRangeInput {...props} />
        : type === "duration" ? <DurationInput {...props} />
          : type === "color" ? <ColorInput label={setting.label} value={value || "#808080"} placeholder={value ? undefined : "+"} disabled={disabled} onChange={onChange} />
            : type === "number" ? <SliderInput {...props} /> : <ManyInput {...props} />
  const clears = !setting.required && type !== "choice" && type !== "number"
  if (!clears) return control
  return <div className={cn("flex min-w-0 items-center gap-1", ["color", "duration"].includes(type) || "w-full")}>
    {control}
    {value && <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 text-haku-secondary" disabled={disabled} aria-label={`Clear ${setting.label}`} onClick={() => onChange("")}>
      <StudioIcon icon={Cancel01Icon} aria-hidden />
    </Button>}
  </div>
}

/** What a date's button says: the day, or the first and last day. Empty before one is chosen. */
export function shownDate(setting: InputSetting, value: string, formats: SettingFormats) {
  if (connectionSettingType(setting) !== "dateRange") return value && dayText(value, formats, true)
  const range = readSettingRange("dateRange", value)
  return range ? daysText(range, formats) : ""
}

/** The button a date is chosen with. */
export function DateButton({ shown, empty, label, invalid, className, ...props }: Omit<ComponentProps<typeof Button>, "value"> & { shown: string; empty: string; label: string; invalid?: boolean }) {
  return <Button type="button" variant="outline" aria-label={`${label}: ${shown || "not chosen"}`} aria-invalid={invalid || undefined}
    className={cn("w-full min-w-0 shrink justify-between font-normal", className)} {...props}>
    <span className={cn("truncate", !shown && "text-haku-tertiary")}>{shown || empty}</span>
    <StudioIcon icon={Calendar03Icon} aria-hidden />
  </Button>
}

/** A button that shows the date and opens its calendar over the page. */
function DateInput({ setting, value, onChange, disabled, invalid, name, className }: ControlProps) {
  const formats = useSettingFormats()
  const [open, setOpen] = useState(false)
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger disabled={disabled} render={<DateButton name={name} label={setting.label} shown={shownDate(setting, value, formats)} invalid={invalid} className={className}
      empty={connectionSettingType(setting) === "dateRange" ? "Choose dates" : "Choose a date"} />} />
    <PopoverPopup align="start" aria-label={setting.label}>
      <DateCalendar setting={setting} value={value} autoFocus onPick={date => { onChange(date); setOpen(false) }} />
    </PopoverPopup>
  </Popover>
}

/** The calendar of a date, or of a range: its first day, then its last. */
export function DateCalendar({ setting, value, near, autoFocus = false, wide = false, onPick }: {
  setting: InputSetting; value: string
  /** The day to open at without a value. Today, or the nearest day allowed, without one. */
  near?: string
  autoFocus?: boolean
  /** As wide as its place, instead of its own size. */
  wide?: boolean
  onPick: (value: string) => void
}) {
  const { locale, today, firstWeekday } = useSettingFormats()
  // The first day of a range, while the last one is still to be picked.
  const [first, setFirst] = useState<string>()
  const isRange = connectionSettingType(setting) === "dateRange"
  const range = isRange ? readSettingRange("dateRange", value) : undefined
  const limit = (edge: InputSetting["min"]) => edge === undefined || typeof edge === "number" ? undefined : dateLimit(edge, today)
  const min = limit(setting.min), max = limit(setting.max)
  const pick = (day: Date) => {
    const date = dateText(day)
    if (isRange && first === undefined) return setFirst(date)
    setFirst(undefined)
    onPick(isRange ? [first!, date].sort().join("/") : date)
  }
  const picked = first ? { from: dayOf(first), to: undefined } : range && { from: dayOf(range.start), to: dayOf(range.end) }
  const month = (range?.start ?? (isRange ? "" : value)) || near || (min && min > today ? min : max && max < today ? max : today)
  const shared = {
    autoFocus, today: dayOf(today), weekStartsOn: firstWeekday, defaultMonth: dayOf(month), onDayClick: (day: Date, modifiers: { disabled?: boolean }) => { if (!modifiers.disabled) pick(day) },
    disabled: [...min ? [{ before: dayOf(min) }] : [], ...max ? [{ after: dayOf(max) }] : []],
    startMonth: min ? dayOf(min) : new Date(dayOf(today).getFullYear() - 100, 0), endMonth: max ? dayOf(max) : new Date(dayOf(today).getFullYear() + 20, 11),
    // Birthdays and the like are far away; a limited choice is only a few months.
    captionLayout: (min && max ? "label" : "dropdown") as "label" | "dropdown",
    formatters: {
      formatCaption: (day: Date) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(day),
      formatMonthDropdown: (day: Date) => new Intl.DateTimeFormat(locale, { month: "short" }).format(day),
      formatWeekdayName: (day: Date) => new Intl.DateTimeFormat(locale, { weekday: "short" }).format(day).slice(0, 3),
    },
    ...wide ? { fixedWeeks: false, className: "w-full [&_table]:w-full", classNames: { day: "py-px text-center text-sm", day_button: "w-full", weekday: "h-8 p-0 text-xs font-medium text-haku-secondary" } } : {},
  }
  return <>
    {isRange ? <Calendar mode="range" selected={picked} onSelect={() => {}} {...shared} />
      : <Calendar mode="single" selected={value ? dayOf(value) : undefined} onSelect={() => {}} {...shared} />}
    {first && <p role="status" className="pt-2 text-center text-xs text-haku-secondary">Now the last day</p>}
  </>
}

/**
 * A time, in the household's format. It takes what people type, such as 730 or 7.30 pm, and turns it into a time when
 * they leave the field. A touch screen gets its own time wheel.
 */
function TimeInput({ value, onChange, disabled, invalid, name, label, className }: Omit<ControlProps, "setting"> & { label: string }) {
  const { formats } = useSettingFormats()
  const touch = useMediaQuery("(pointer: coarse)")
  const [typed, setTyped] = useState<string>()
  const props = { name, disabled, "aria-label": label, "aria-invalid": invalid || undefined, className: cn("w-28 min-w-0", className) }
  // Wider, because the browser may write AM or PM and a clock beside it, whatever the household's format.
  if (touch) return <Input {...props} className={cn("w-36 min-w-0", className)} type="time" value={value} onChange={event => onChange(event.target.value.slice(0, 5))} />
  const commit = () => {
    if (typed === undefined) return
    setTyped(undefined)
    // What isn't a time goes back to the time before it.
    const time = readTime(typed)
    if (time && time !== value) onChange(time)
  }
  return <Input {...props} value={typed ?? (value ? clockTime(value, formats) : "")} placeholder={clockTime("07:30", formats)} autoComplete="off" maxLength={12}
    onChange={event => { setTyped(event.target.value); const time = readTime(event.target.value); if (time && /\d\d\s*([ap]\.?m\.?)?$/i.test(event.target.value) && time !== value) onChange(time) }}
    onBlur={commit} onKeyDown={event => { if (event.key === "Enter") commit() }} />
}

/** Two times. The second may be earlier: the next morning. */
function TimeRangeInput({ setting, value, onChange, name, ...rest }: ControlProps) {
  // One side alone isn't a value yet, so it waits here.
  const [half, setHalf] = useState<{ start: string; end: string }>()
  const range = half ?? readSettingRange("timeRange", value) ?? { start: "", end: "" }
  const change = (next: { start: string; end: string }) => {
    const whole = next.start && next.end
    setHalf(whole ? undefined : next)
    if (whole) onChange(`${next.start}/${next.end}`)
  }
  return <div role="group" aria-label={setting.label} className="flex min-w-0 items-center gap-2">
    <TimeInput {...rest} name={name} label={`${setting.label}, from`} value={range.start} onChange={start => change({ ...range, start })} />
    <span className="text-haku-secondary">to</span>
    <TimeInput {...rest} label={`${setting.label}, to`} value={range.end} onChange={end => change({ ...range, end })} />
  </div>
}

/** Hours and minutes, or only the one that the limits leave. */
function DurationInput({ setting, value, onChange, disabled, invalid, name }: ControlProps) {
  const [typed, setTyped] = useState<{ hours: string; minutes: string }>()
  const hasHours = typeof setting.max !== "number" || setting.max >= 60
  const hasMinutes = !setting.step || setting.step % 60 !== 0
  const total = Number(value)
  const current = typed ?? (value === "" ? { hours: "", minutes: "" } : { hours: hasHours ? String(Math.floor(total / 60)) : "", minutes: String(hasHours ? total % 60 : total) })
  const change = (next: { hours: string; minutes: string }) => {
    setTyped(next)
    onChange(next.hours || next.minutes ? String(Number(next.hours) * 60 + Number(next.minutes)) : "")
  }
  const box = (part: "hours" | "minutes", unit: string, width: string, first: boolean) => <InputGroup className={width}>
    <InputGroupInput name={first ? name : undefined} aria-label={`${setting.label}, ${part}`} aria-invalid={invalid || undefined} inputMode="numeric" maxLength={4} disabled={disabled}
      value={current[part]} onChange={event => change({ ...current, [part]: event.target.value.replace(/\D/g, "") })} onBlur={() => setTyped(undefined)} />
    <InputGroupAddon align="inline-end"><InputGroupText>{unit}</InputGroupText></InputGroupAddon>
  </InputGroup>
  return <div role="group" aria-label={setting.label} className="flex items-center gap-2">
    {hasHours && box("hours", "h", "w-20", true)}
    {hasMinutes && box("minutes", "min", "w-24", !hasHours)}
  </div>
}

function SliderInput({ setting, value, onChange, disabled }: ControlProps) {
  const [min, max] = [setting.min, setting.max].map(Number) as [number, number]
  const number = value === "" ? min : Number(value)
  return <div className="flex w-full min-w-0 items-center gap-3">
    <Slider className="flex-1" min={min} max={max} step={setting.step ?? 1} value={number} disabled={disabled} getAriaLabel={() => setting.label}
      onValueChange={next => onChange(String(Array.isArray(next) ? next[0] : next))} />
    <span className="min-w-12 shrink-0 text-end text-sm text-haku-secondary tabular-nums">{number}{setting.unit && ` ${setting.unit}`}</span>
  </div>
}

/** Several of a few options, each a button that stays down. */
function ManyInput({ setting, value, onChange, disabled }: ControlProps) {
  const options = setting.options ?? []
  return <ToggleGroupPrimitive multiple aria-label={setting.label} disabled={disabled} value={readPicked(value) ?? []} className="flex flex-wrap gap-1.5"
    // Kept in the order of the options, whatever order they were picked in.
    onValueChange={picked => onChange(JSON.stringify(options.map(option => option.value).filter(option => picked.includes(option))))}>
    {options.map(option => <Toggle key={option.value} value={option.value} variant="outline" size="sm">{option.label}</Toggle>)}
  </ToggleGroupPrimitive>
}

/** Names the group a control forms, for one that isn't a single box. */
export function ControlField({ label, children, footer }: { label: ReactNode; children: ReactNode; footer: ReactNode }) {
  const id = useId()
  return <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col items-start gap-2">
    <span id={id} className="text-base/4.5 font-medium sm:text-sm/4">{label}</span>
    {children}
    {footer}
  </div>
}

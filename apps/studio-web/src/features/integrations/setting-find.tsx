// The small form that adds to a list (HAK-842): its values and fields, and the dialog that looks up what it asks for and
// adds a match. A list whose items are forms uses the fields alone.
import { Fragment, useEffect, useId, useRef, useState, type FocusEvent, type FormEvent, type ReactNode } from "react"
import { RequestError } from "@haku/browser"
import { useQuery } from "@tanstack/react-query"
import { ArrowDataTransferHorizontalIcon, ArrowRight01Icon, PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { connectionSettingDefault, connectionSettingType, readFound, settingFieldIssues, settingForm, visibleSettings } from "@haku/contracts"
import type { V1ExtensionSettingField, V1IntegrationSettingOption } from "@haku/contracts"
import { studioApi, type Integration } from "@/api/client"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Radio, RadioGroup } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { SettingField, type ConnectionSetting } from "./connection-settings"
import { integrationKeys } from "./data"
import { ControlField, DateButton, DateCalendar, shownDate } from "./setting-inputs"
import { chosen, OptionLine, searchProblem, SettingSearch, waits } from "./setting-search"
import { changeText, shortDayText, useSettingFormats, withArticle } from "./setting-values"

type Values = Record<string, string>

/** The values a new item's form starts with. */
export const startValues = (fields: readonly V1ExtensionSettingField[]): Values => Object.fromEntries(fields.map(field => [field.key, connectionSettingDefault(field)]))
/** The values that go on: those of the fields that show and hold something. */
const filledOf = (fields: readonly V1ExtensionSettingField[], values: Values): Values =>
  Object.fromEntries(visibleSettings(fields, values).map(({ key }) => [key, (values[key] ?? "").trim()]).filter(([, value]) => value))

/** A form's values and what is wrong with them. A problem shows once the Owner tries to go on, until they change that field. */
export function useItemForm(fields: readonly V1ExtensionSettingField[], initial: Values) {
  const { today } = useSettingFormats()
  const [values, setValues] = useState(initial)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const shown = visibleSettings(fields, values)
  const form = useRef<HTMLFormElement>(null)
  const show = (next: Record<string, string>) => {
    setProblems(next)
    const first = shown.find(({ key }) => next[key])
    if (first) form.current?.querySelector<HTMLElement>(`[name="connection-setting-${first.key}"]`)?.focus()
  }
  const issues = (of = values) => settingFieldIssues(fields, filledOf(fields, of), { today, stored: initial })
  return {
    form, shown, values, problems, issues, show, filled: filledOf(fields, values),
    change(changes: Values) {
      setValues(current => ({ ...current, ...changes }))
      setProblems(current => Object.fromEntries(Object.entries(current).filter(([name]) => !(name in changes))))
    },
    reset(next: Values) {
      setValues(next)
      setProblems({})
    },
    /** Whether the values can go on. */
    check() {
      const found = issues()
      show(Object.fromEntries(found.map(({ key, message }) => [key, message])))
      return found.length === 0
    },
  }
}
type ItemForm = ReturnType<typeof useItemForm>

/** The fields of a form that show, two beside each other where there are only two short ones. */
export function ItemFields({ form, integration, setting, search, formKey, swap, disabled = false, dateField, onChange = form.change }: {
  form: ItemForm; integration: Integration; setting: ConnectionSetting; search: Record<string, string>
  /** The form's key, when the setting has several. */
  formKey?: string
  swap?: readonly [string, string]
  disabled?: boolean
  /** Draws one date field's button, for a form with the calendar in it. */
  dateField?: { key: string; control: ReactNode }
  onChange?: (changes: Values) => void
}) {
  const field = (setting_: V1ExtensionSettingField) => {
    const { key, label } = setting_
    const value = form.values[key] ?? ""
    const problem = form.problems[key]
    const name = `connection-setting-${key}`
    const title = <>{label}{!setting_.required && <span className="text-haku-secondary"> (optional)</span>}</>
    const footer = problem ? <p className="text-xs text-destructive-foreground">{problem}</p> : setting_.help && <p className="text-xs text-muted-foreground">{setting_.help}</p>
    if (dateField?.key === key) return <ControlField key={key} label={title} footer={footer}>{dateField.control}</ControlField>
    if (setting_.search) {
      const found = readFound(value)
      const text = found && [found.label, found.code].filter(Boolean).join(" · ")
      return <ControlField key={key} label={title} footer={footer}>
        <SettingSearch integration={integration} setting={setting} search={search} at={{ ...formKey === undefined ? {} : { form: formKey }, field: key }} codes={false} label={label} name={name} invalid={Boolean(problem)} disabled={disabled}
          placeholder={text || setting_.placeholder || "Search"} picked={text ?? ""} onPick={option => onChange({ [key]: JSON.stringify(chosen(option)) })} />
      </ControlField>
    }
    return <SettingField key={key} setting={setting_} value={value} disabled={disabled} problem={problem} extensionId={undefined} onChange={next => onChange({ [key]: next })} />
  }
  const pair = swap && form.shown.filter(({ key }) => swap.includes(key))
  const swapped = pair?.length === 2 ? pair as [V1ExtensionSettingField, V1ExtensionSettingField] : undefined
  const rest = form.shown.filter(item => !swapped?.includes(item))
  const beside = rest.length === 2 && !swapped && rest.every(item => !item.multiline && !item.multiple && !item.type.endsWith("Range"))
  return <div className={cn("grid min-w-0 items-start gap-x-3 gap-y-4", beside && "grid-cols-2")}>
    {swapped && <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
      {field(swapped[0])}
      {/* Level with the boxes, under the labels. */}
      <Button type="button" variant="ghost" size="icon" className="mt-6.5 text-haku-secondary sm:mt-6" disabled={disabled} aria-label={`Swap ${swapped[0].label} and ${swapped[1].label}`}
        onClick={() => onChange({ [swapped[0].key]: form.values[swapped[1].key] ?? "", [swapped[1].key]: form.values[swapped[0].key] ?? "" })}>
        <StudioIcon icon={ArrowDataTransferHorizontalIcon} aria-hidden />
      </Button>
      {field(swapped[1])}
    </div>}
    {rest.map(item => <Fragment key={item.key}>{field(item)}</Fragment>)}
  </div>
}

type FindProps = {
  integration: Integration; setting: ConnectionSetting
  /** The unsaved plain settings. */
  search: Record<string, string>
  /** How many more the list takes. */
  room: number
  added: ReadonlySet<string>; phone: boolean; codes: boolean; onAdd: (option: V1IntegrationSettingOption) => void
}

/** Adds to a list with the setting's form: it asks the service, then the Owner adds a match. */
export function FindWithForm(props: FindProps) {
  const [open, setOpen] = useState(false)
  // A new form each time it opens, and not while it closes.
  const [round, setRound] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  return <>
    <Button ref={button} variant="outline" className="justify-self-start" disabled={props.room < 1} onClick={() => { setRound(round + 1); setOpen(true) }}>
      <StudioIcon icon={PlusSignIcon} aria-hidden />Add {withArticle(props.setting.item!)}
    </Button>
    {round > 0 && <FindDialog key={round} {...props} open={open} onOpenChange={setOpen} finalFocus={() => button.current} />}
  </>
}

/** Types whose value is still being written, so it counts once the field is left. */
const typed = (field: V1ExtensionSettingField | undefined) => !!field && ["text", "number", "duration"].includes(connectionSettingType(field)) && !field.slider

function FindDialog({ integration, setting, search, room, added, phone, codes, onAdd, open, onOpenChange, finalFocus }: FindProps & {
  open: boolean; onOpenChange: (open: boolean) => void; finalFocus: () => HTMLElement | null
}) {
  const formats = useSettingFormats()
  const noun = setting.item!
  const auto = setting.find === "auto"
  const formId = useId()
  const [formKey, setFormKey] = useState(setting.forms?.[0]!.key)
  const fieldsOf = (key: string | undefined) => settingForm(setting, key ?? null) ?? []
  const fields = fieldsOf(formKey)
  const form = useItemForm(fields, startValues(fields))
  /** What was looked up last, until a field changes, and the settings it went with: adding the match changes those. */
  const [asked, setAsked] = useState<{ form?: string; fields: Values }>()
  const [askedWith, setAskedWith] = useState(search)
  const [pick, setPick] = useState<string>()
  /** The match just added, while the dialog offers what may follow it. */
  const [done, setDone] = useState<V1IntegrationSettingOption>()
  // A search can cost the household something, so its answer is kept for as long as the page is.
  const find = useQuery({
    queryKey: [...integrationKeys.detail(integration.id), "setting-find", setting.key, JSON.stringify(asked), JSON.stringify(askedWith)],
    queryFn: () => studioApi.searchIntegrationSettingOptions(integration.id, setting.key, asked!, askedWith),
    enabled: asked !== undefined && !done,
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, retryOnMount: false,
    ...waits,
  })
  const answer = asked && !find.isFetching ? find.data : undefined
  const failure = asked && !find.isFetching && find.isError ? find.error : undefined
  const failed = failure instanceof RequestError ? failure.problem : undefined
  /** What the service says is wrong with a field. */
  const atFields: Record<string, string> = failed?.field ? { [failed.field]: failed.testMessage ?? "Check this." }
    : Object.fromEntries((failed?.issues ?? []).filter(({ path }) => path.startsWith("/fields/")).map(({ path, message }) => [path.slice(8), message]))
  const wrongField = fields.find(({ key }) => atFields[key])?.key
  const focusWrong = useRef(form.form)
  useEffect(() => {
    if (wrongField && !auto) focusWrong.current.current?.querySelector<HTMLElement>(`[name="connection-setting-${wrongField}"]`)?.focus()
  }, [failure, wrongField, auto])

  const options = answer?.options ?? []
  const free = options.filter(option => !added.has(option.value))
  const picked = free.find(option => option.value === pick) ?? free[0]
  const ask = (values: Values) => {
    const next = { ...formKey === undefined ? {} : { form: formKey }, fields: filledOf(fields, values) }
    if (find.isError && JSON.stringify(next) === JSON.stringify(asked)) void find.refetch()
    setAsked(next)
    setAskedWith(search)
  }
  const complete = form.issues().length === 0
  /** Takes changed values, and looks them up at once when nothing is missing and none is still being written. */
  const change = (changes: Values) => {
    form.change(changes)
    const values = { ...form.values, ...changes }
    const settled = auto && !Object.keys(changes).some(key => typed(fields.find(field => field.key === key)))
    if (settled && form.issues(values).length === 0) ask(values)
    else setAsked(undefined)
  }
  const leave = (event: FocusEvent<HTMLFormElement>) => {
    // Going to another window, or to a button outside the form such as Cancel, is no wish to look anything up.
    const outside = event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)
    if (!auto || asked || outside || document.activeElement === event.target) return
    const field = fields.find(({ key }) => (event.target as HTMLElement).getAttribute("name") === `connection-setting-${key}`)
    if (!typed(field)) return
    const issues = form.issues()
    if (!issues.length) return ask(form.values)
    const own = issues.find(({ key }) => key === field!.key)
    if (own && form.values[field!.key]?.trim()) form.show({ [field!.key]: own.message })
  }
  /** Starts a form, with some of its fields filled in. */
  const start = (key: string | undefined, values: Values) => {
    setFormKey(key)
    form.reset({ ...startValues(fieldsOf(key)), ...values })
    setAsked(undefined)
    setDone(undefined)
  }
  const switchTo = (key: string) => {
    // What the two forms have in common stays, such as the date.
    const kept = fieldsOf(key).filter(next => fields.some(field => field.key === next.key && field.type === next.type && field.search === next.search) && form.values[next.key])
    start(key, Object.fromEntries(kept.map(field => [field.key, form.values[field.key]!])))
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (asked && find.isFetching) return
    if (!picked) { if (form.check()) ask(form.values); return }
    onAdd(picked)
    if (picked.next && room > 1) setDone(picked)
    else onOpenChange(false)
  }

  // In a form that looks things up by itself, its one date has its calendar in the form, and the matches take its place.
  const dates = form.shown.filter(field => field.type === "date" || field.type === "dateRange")
  const date = auto && dates.length === 1 ? dates[0] : undefined
  const [calendar, setCalendar] = useState(false)
  const dateValue = date ? form.values[date.key] ?? "" : ""
  // The way back is near the way there.
  const [near, setNear] = useState<string>()
  const showsCalendar = date !== undefined && (!dateValue || calendar)
  const pickDate = (value: string) => { setCalendar(false); setNear(value.slice(0, 10)); change({ [date!.key]: value }) }

  const shared = { phone, open, onOpenChange, onOpenChangeComplete: () => {}, finalFocus }
  if (done) return <ResponsiveOverlay {...shared} title={`${noun[0]!.toUpperCase()}${noun.slice(1)} added`}
    footer={<>
      <Button variant="ghost" onClick={() => start(formKey, {})}>Add another</Button>
      <Button onClick={() => onOpenChange(false)}>Done</Button>
    </>}>
    <div className="grid gap-3">
      <div className="flex items-center gap-4 rounded-xl border border-haku-divider-subtle px-4 py-3.5">
        <MatchLine option={done} code={done.code ?? (codes ? done.value : undefined)} /><StudioIcon icon={Tick02Icon} className="size-5 shrink-0 text-haku-jade" aria-hidden />
      </div>
      <button type="button" onClick={() => start(done.next!.form ?? formKey, done.next!.fields)}
        className="flex items-center gap-3 rounded-xl border border-dashed border-haku-divider px-4 py-3.5 text-start outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
        <StudioIcon icon={ArrowDataTransferHorizontalIcon} className="size-5 shrink-0 text-haku-secondary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{done.next!.label}</span>
          {done.next!.detail && <span className="block truncate text-xs text-haku-secondary">{done.next!.detail}</span>}
        </span>
        <StudioIcon icon={ArrowRight01Icon} className="size-4 shrink-0 text-haku-secondary" aria-hidden />
      </button>
    </div>
  </ResponsiveOverlay>

  const searching = asked !== undefined && find.isFetching
  // Without a Find button there is one only while typed values wait to be looked up.
  const adds = picked !== undefined || (auto && (searching || !complete || answer !== undefined))
  const shownForm = { ...form, problems: { ...atFields, ...form.problems } }
  return <ResponsiveOverlay {...shared} title={`Add ${withArticle(noun)}`} description={setting.help}
    footer={<>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId} variant={adds ? "jade" : "default"} loading={searching} disabled={adds && !picked}>
        {!adds ? `Find ${noun}` : `Add ${auto && picked?.code ? picked.code : noun}`}
      </Button>
    </>}>
    <div className="grid gap-4">
      {setting.forms && setting.forms.length > 1 && <ChoiceSegments aria-label={`Ways to find ${withArticle(noun)}`} value={formKey!} onChange={switchTo}
        className="w-full" itemClassName="flex-1" options={setting.forms.map(({ key, label }) => ({ value: key, label }))} />}
      <form key={formKey} ref={form.form} id={formId} noValidate onSubmit={submit} onBlur={leave} className="grid gap-4">
        <ItemFields form={shownForm} integration={integration} setting={setting} search={search} {...formKey === undefined ? {} : { formKey }} swap={setting.forms?.find(({ key }) => key === formKey)?.swap}
          disabled={searching && !auto} onChange={change}
          dateField={date && { key: date.key, control: <DateButton name={`connection-setting-${date.key}`} label={date.label} empty="Choose below" shown={date.type === "date" && dateValue ? shortDayText(dateValue, formats) : shownDate(date, dateValue, formats)}
            invalid={Boolean(shownForm.problems[date.key])} aria-expanded={showsCalendar} className={cn(showsCalendar && "border-ring")} onClick={() => setCalendar(!calendar)} /> }} />
        {showsCalendar ? <DateCalendar key={near} wide setting={date} value={dateValue} near={near} onPick={pickDate} /> : <>
          {searching && auto && <div role="status" aria-label="Looking it up" className="flex h-16 items-center gap-4 rounded-xl border border-haku-divider-subtle px-4">
            <Skeleton className="size-4 rounded-full" /><Skeleton className="h-4 w-24" /><Skeleton className="h-4 flex-1" />
          </div>}
          {answer?.message && options.length > 0 && <p className="text-sm text-haku-secondary">{answer.message}</p>}
          {options.length > 0 && <RadioGroup aria-label="Matches" value={picked?.value ?? ""} onValueChange={value => setPick(value as string)}
            className="gap-0 divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle">
            {options.map(option => <label key={option.value} className={cn("flex items-center gap-3 px-3.5 py-3", added.has(option.value) ? "opacity-64" : "cursor-pointer", auto && options.length > 1 && option === picked && "bg-accent/60")}>
              <Radio value={option.value} disabled={added.has(option.value)} />
              <MatchLine option={added.has(option.value) ? { ...option, meta: "Added" } : option} code={options.length > 1 || option.start ? option.code ?? (codes ? option.value : undefined) : undefined} />
            </label>)}
          </RadioGroup>}
          <div role="status" className="empty:hidden">{answer && options.length === 0 && <div className="grid justify-items-center gap-3 rounded-xl border border-haku-divider-subtle px-4 py-6 text-center text-sm">
            <span>{answer.message ?? "No matches"}</span>
            {answer.try && <span className="flex flex-wrap justify-center gap-2">{answer.try.map(changes => <Button key={JSON.stringify(changes)} type="button" variant="outline" size="sm"
              onClick={() => { const values = { ...form.values, ...changes }; form.change(changes); if (form.issues(values).length === 0) ask(values); else setAsked(undefined) }}>
              {changeText(fields, changes, formats)}
            </Button>)}</span>}
          </div>}</div>
          {failure && !wrongField && <Alert variant="error" role="alert">
            <AlertTitle>{searchProblem(failure)}</AlertTitle>
            {auto && <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => void find.refetch()}>Try again</Button>}
          </Alert>}
        </>}
      </form>
    </div>
  </ResponsiveOverlay>
}

/** A match as a journey between its two ends, or as its label. */
function MatchLine({ option, code }: { option: V1IntegrationSettingOption; code: string | undefined }) {
  const { start, end, length, note, label, meta } = option
  if (!start || !end) return <OptionLine option={option} code={code} />
  const point = ({ text, note }: { text: string; note?: string }, className: string) => <span className={cn("shrink-0", className)}>
    <span className="block text-base leading-5 font-medium tabular-nums">{text}</span>{note && <span className="block font-mono text-xs text-haku-secondary">{note}</span>}
  </span>
  return <span className="flex min-w-0 flex-1 items-center gap-3">
    <span className="w-20 shrink-0 sm:w-28">
      <span className="block truncate font-mono text-sm">{code ?? label}</span>
      {note && <span className="block truncate text-xs text-haku-secondary">{note}</span>}
    </span>
    {point(start, "")}
    <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs text-haku-secondary">
      {(meta === "Added" ? meta : length) && <span className="whitespace-nowrap">{meta === "Added" ? meta : length}</span>}
      <span aria-hidden className="flex w-full items-center">
        <span className="size-1.5 rounded-full border border-current" /><span className="h-px flex-1 bg-current opacity-35" /><span className="size-1.5 rounded-full bg-current" />
      </span>
    </span>
    {point(end, "text-end")}
  </span>
}

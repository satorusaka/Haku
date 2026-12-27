// Adding to a setting that holds a list of private links, such as calendars (HAK-555): paste a link, or sign in to a
// calendar server and choose from its calendars (HAK-557). Nothing is saved until the Owner sends the form around it.
import { ArrowUpRight01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useRef, useState, type RefObject } from "react"
import { readGuideStep, readSecretAddress } from "@haku/contracts"
import type { V1ExtensionConnectionSetting, V1IntegrationAddressAccount } from "@haku/contracts"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { ConnectionSetting, SavedAddressAccount } from "./connection-settings"

/** A link as Studio sends it: a new one has its `url`, a saved one its `id`. */
export type AddressEdit = { id?: string; label?: string; url?: string; account?: string; color?: string; tasks?: true }
/** A sign-in as Studio sends it: a saved one needs only its `id`, with a `password` to replace the old one. */
export type AccountEdit = { kind: "account"; id: string; label?: string; url?: string; username?: string; password?: string }
export type AddressItem = AddressEdit | AccountEdit

export type FoundCalendars = Extract<V1IntegrationAddressAccount, { result: "found" }>
type Guide = NonNullable<V1ExtensionConnectionSetting["addresses"]>["guides"][number]

export const itemOf = (setting: ConnectionSetting) => setting.addresses?.item ?? "link"
/** "calendar", "2 calendars". */
export const counted = (setting: ConnectionSetting, count: number) => count === 1 ? itemOf(setting) : `${count || ""} ${itemOf(setting)}s`.trim()

type Listed = { tasks?: true }
/** "2 calendars and 1 list", for what an account has. */
export function tally(setting: ConnectionSetting, items: readonly Listed[]) {
  const lists = items.filter(({ tasks }) => tasks).length, rest = items.length - lists
  return [rest || !lists ? `${rest} ${itemOf(setting)}${rest === 1 ? "" : "s"}` : "", lists ? `${lists} ${lists === 1 ? "list" : "lists"}` : ""].filter(Boolean).join(" and ")
}
/** "calendars", or "calendars and lists" for an account with task lists too. */
export const kindsOf = (setting: ConnectionSetting, items: readonly Listed[] = []) => `${itemOf(setting)}s${items.some(({ tasks }) => tasks) ? " and lists" : ""}`
/** What Haku does with what an account has. */
export const usesNote = (items: readonly Listed[] = []) => items.some(({ tasks }) => tasks) ? "Haku only reads calendars, and ticks off tasks in lists." : "Haku only reads them."
/** Tells a calendar from the task list a server keeps at the same address. */
export const choiceKey = ({ url, tasks }: { url: string; tasks?: true }) => tasks ? `tasks ${url}` : url

/** How long after the last keystroke a link is checked. */
const settleMs = 400

/** Checks the link in the box once the Owner stops typing. An answer about an earlier link is ignored. */
function useAddressCheck(extensionId: string, key: string, typed: string) {
  const url = typed.trim()
  const { mutate, reset, ...check } = useMutation({
    gcTime: 0, mutationFn: (link: string) => studioApi.checkIntegrationAddress({ extensionId, key, url: link }),
  })
  const [settled, setSettled] = useState("")
  useEffect(() => {
    if (!url) { setSettled(""); reset(); return }
    const timer = setTimeout(() => {
      setSettled(url)
      if (readSecretAddress(url)) mutate(url)
    }, settleMs)
    return () => clearTimeout(timer)
  }, [url, mutate, reset])
  const current = settled === url && check.variables === url
  const answer = current ? check.data : undefined
  return {
    checking: current && check.isPending,
    /** The extension read it, or only its certificate stands in the way, which the Owner can trust once it is saved. */
    found: answer?.result === "found" ? answer : answer?.result === "untrustedCertificate" ? { label: null, detail: null, untrusted: true } : undefined,
    /** It is a calendar server, which wants a username and password. */
    server: answer?.result === "signIn",
    problem: url && settled === url && !readSecretAddress(url) ? "This isn’t a web address."
      : answer?.result === "refused" ? answer.message : current && check.isError ? problemMessage(check.error) : undefined,
  }
}

/** Why a sign-in didn't work, or undefined when it did or wasn't tried. */
export function signInProblem(answer: V1IntegrationAddressAccount | undefined, error: unknown, account: Guide["account"]) {
  return answer?.result === "rejected" ? account?.refused ?? "The server didn’t accept this username and password."
    : answer?.result === "refused" ? answer.message : error ? problemMessage(error) : undefined
}

/** What the Owner is adding: the guide they follow, what they typed, and the items it comes to once that is known. */
export function useAddressEntry({ setting, extensionId, replacing = false, accounts = [] }: {
  setting: ConnectionSetting
  extensionId: string
  /** Whether this takes the place of one saved link, which keeps its name and can't become an account. */
  replacing?: boolean
  /** The sign-ins already saved: signing in to one again adds to it. */
  accounts?: readonly SavedAddressAccount[]
}) {
  const guides = setting.addresses?.guides ?? []
  const [service, setService] = useState(guides[0]?.title ?? "")
  const [linkInstead, setLinkInstead] = useState(false)
  const [typed, setTyped] = useState("")
  const [name, setName] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [accountId] = useState(() => Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, "0")).join(""))
  const guide = guides.find(({ title }) => title === service)
  const asked = linkInstead ? guide?.link : guide
  const server = linkInstead ? undefined : guide?.account?.server
  // Signing in at a known server needs no address, so what was typed for another guide isn't checked.
  const checked = useAddressCheck(extensionId, setting.key, server ? "" : typed)
  const check = replacing && checked.server ? { ...checked, server: false, problem: `This is a ${itemOf(setting)} server. Add it with Add a ${itemOf(setting)}.` } : checked
  const signingIn = Boolean(server) || check.server
  const signIn = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.checkAddressAccount({ extensionId, key: setting.key, url: server ?? typed.trim(), username: username.trim(), password }),
    onSuccess: answer => { if (answer.result === "found") setPicked(new Set(answer.calendars.length === 1 ? [choiceKey(answer.calendars[0]!)] : [])) },
  })
  const { reset } = signIn
  const account = signIn.data?.result === "found" ? signIn.data : undefined
  const from = guide?.account?.title ?? readSecretAddress(server ?? typed)?.host ?? service

  let items: AddressItem[] = []
  if (account) {
    const host = URL.parse(account.url)?.host
    const id = accounts.find(saved => saved.host === host && saved.username === username.trim())?.id ?? accountId
    const chosen = account.calendars.filter(item => picked.has(choiceKey(item)))
    if (chosen.length) items = [{ kind: "account", id, label: from, url: account.url, username: username.trim(), password },
      ...chosen.map(({ label, url, color, tasks }) => ({ label, url, ...color ? { color } : {}, account: id, ...tasks ? { tasks } : {} }))]
  } else if (!signingIn && check.found) {
    const label = check.found.label ?? (name.trim() || undefined)
    items = [{ ...label ? { label } : {}, url: typed.trim() }]
  }
  const edit = <Value,>(set: (value: Value) => void) => (value: Value) => { set(value); reset() }
  return {
    setting, guides, guide, asked, naming: !replacing, server, check, signingIn, account, from, picked, setPicked, items,
    canSignIn: signingIn && Boolean(username.trim() && password), signIn: () => signIn.mutate(), signsIn: signIn.isPending,
    problem: signInProblem(signIn.data, signIn.error, guide?.account), back: reset,
    service, setService: edit((next: string) => { setService(next); setLinkInstead(false) }), useLink: edit((instead: boolean) => setLinkInstead(instead)),
    typed, setTyped: edit(setTyped), name, setName, username, setUsername: edit(setUsername), password, setPassword: edit(setPassword),
  }
}
export type AddressEntryState = ReturnType<typeof useAddressEntry>

export function GuideSteps({ steps }: { steps: readonly string[] }) {
  if (!steps.length) return null
  return <ol className="grid gap-2.5 text-sm text-haku-secondary">{steps.map((step, index) => <li key={step} className="flex gap-3">
    <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-haku-raised text-xs">{index + 1}</span>
    <span>{readGuideStep(step).map(({ text, bold, url }, part) => url
      ? <a key={part} href={url} target="_blank" rel="noreferrer" className="text-haku-primary underline underline-offset-4">{text}<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="ms-1 inline size-3.5" /></a>
      : bold ? <b key={part} className="font-medium text-haku-primary">{text}</b> : text)}</span>
  </li>)}</ol>
}

const Found = ({ children }: { children: string }) => <p role="status" className="flex items-center gap-2 text-sm text-haku-positive">
  <StudioIcon icon={CheckmarkCircle02Icon} aria-hidden size={18} className="shrink-0" />{children}</p>

/** The password of a calendar server, with why the last one didn't work. */
export function PasswordField({ label, note, value, onChange, problem, disabled, inputRef }: {
  label: string; note?: string; value: string; onChange: (value: string) => void; problem: string | undefined; disabled?: boolean; inputRef?: RefObject<HTMLInputElement | null>
}) {
  return <Field invalid={Boolean(problem)}>
    <FieldLabel>{label}</FieldLabel>
    <Input ref={inputRef} type="password" autoComplete="off" maxLength={256} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
    {problem ? <FieldError match>{problem}</FieldError> : note && <FieldDescription>{note}</FieldDescription>}
  </Field>
}

/** Where to find a link or password, the boxes to put it in, and what it turned out to be. */
export function AddressFields({ entry, problem, disabled, inputRef }: {
  entry: AddressEntryState
  /** Why the form can't be sent yet. */
  problem?: string
  disabled?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const { setting, guides, guide, asked, server, check, signingIn, typed, name } = entry
  const url = typed.trim(), { found, checking } = check
  const busy = disabled || entry.signsIn
  const missing = !signingIn || !server ? undefined : problem
  const wrong = check.problem ?? (url ? undefined : problem)
  const field = `connection-setting-${setting.key}`
  return <div className="grid gap-5">
    {guides.length > 1 && <ChoiceSegments aria-label="From" value={entry.service} onChange={entry.setService} disabled={busy} className="w-full" itemClassName="flex-1"
      options={guides.map(({ title }) => ({ value: title, label: title }))} />}
    <GuideSteps steps={asked?.steps ?? []} />
    {!server && <Field invalid={Boolean(wrong)}>
      <FieldLabel>{asked?.field ?? "Address"}</FieldLabel>
      {/* A link is as good as a password, so it stays hidden; a server's address has to be readable. */}
      <Input ref={inputRef} name={field} type={guide?.account && asked === guide ? "text" : "password"} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Paste it here" value={typed}
        maxLength={2000} disabled={busy} onChange={event => entry.setTyped(event.target.value)} />
      {wrong ? <FieldError match>{wrong}</FieldError> : asked?.note && !url && <FieldDescription>{asked.note}</FieldDescription>}
      {checking && <p role="status" className="flex items-center gap-2 text-sm text-haku-secondary"><Spinner className="size-4" />Checking…</p>}
      {check.server && <Found>{`Found a ${itemOf(setting)} server`}</Found>}
      {found && <Found>{"untrusted" in found ? "Found it. Trust its certificate on the integration’s page after adding."
        : `Found ${[found.label ?? `the ${itemOf(setting)}`, found.detail].filter(Boolean).join(", ")}`}</Found>}
    </Field>}
    {signingIn && <>
      <Field invalid={Boolean(missing)}>
        <FieldLabel>{guide?.account?.username ?? "Username"}</FieldLabel>
        <Input ref={server ? inputRef : undefined} name={server ? field : undefined} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={254}
          value={entry.username} disabled={busy} onChange={event => entry.setUsername(event.target.value)} />
        {missing && <FieldError match>{missing}</FieldError>}
      </Field>
      <PasswordField label={guide?.account?.password ?? "Password"} note={guide?.account?.note} value={entry.password} onChange={entry.setPassword}
        problem={entry.problem} disabled={busy} />
    </>}
    {server && guide?.link && <Button variant="link" className="h-auto justify-self-start p-0 text-haku-secondary underline" disabled={busy} onClick={() => entry.useLink(true)}>{guide.link.label}</Button>}
    {entry.naming && found && !found.label && <Field>
      <FieldLabel>Name</FieldLabel>
      <Input value={name} maxLength={120} autoComplete="off" disabled={busy} onChange={event => entry.setName(event.target.value)} />
    </Field>}
  </div>
}

/** An account's calendars, to pick from. Once the list is full the others can't be picked. */
export function CalendarChoices({ setting, calendars, picked, onChange, room, disabled }: {
  setting: ConnectionSetting
  calendars: FoundCalendars["calendars"]
  picked: ReadonlySet<string>
  onChange: (picked: ReadonlySet<string>) => void
  /** The most that can be picked. */
  room: number
  disabled?: boolean
}) {
  const list = useRef<HTMLDivElement>(null)
  // The button that led here is gone or disabled now, so the first choice takes focus.
  useEffect(() => list.current?.querySelector<HTMLElement>("[role=checkbox]")?.focus(), [])
  if (!calendars.length) return <p className="text-sm text-haku-secondary">This account has no {itemOf(setting)}s.</p>
  const full = picked.size >= room
  const lists = calendars.filter(({ tasks }) => tasks), rest = calendars.filter(({ tasks }) => !tasks)
  const choices = (label: string, items: typeof calendars) => <ul aria-label={label} className="overflow-hidden rounded-xl border border-haku-divider-subtle [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle">
    {items.map(item => {
      const key = choiceKey(item)
      return <li key={key}>
        <label className="flex min-h-12 items-center gap-3 px-3.5 has-data-disabled:opacity-64">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-haku-divider" style={item.color ? { background: item.color } : undefined} />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <Checkbox aria-label={item.label} checked={picked.has(key)} disabled={disabled || (full && !picked.has(key))}
            onCheckedChange={on => onChange(new Set(on ? [...picked, key] : [...picked].filter(other => other !== key)))} />
        </label>
      </li>
    })}
  </ul>
  return <div ref={list} className="grid gap-2">
    {lists.length ? <div className="grid gap-4">
      {[[setting.label, rest] as const, ["To-do lists", lists] as const].map(([title, items]) => items.length > 0 && <div key={title} className="grid gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {choices(title, items)}
      </div>)}
    </div> : choices(setting.label, rest)}
    {full && picked.size < calendars.length && <p className="text-sm text-haku-secondary">Haku holds up to {setting.maxItems ?? 20} {kindsOf(setting, lists)}.</p>}
  </div>
}

/** The same steps inside another form, such as Add integration's. `onChange` gets what to save, or nothing yet. */
export function AddressEntry({ setting, extensionId, onChange, problem, disabled }: {
  setting: ConnectionSetting
  extensionId: string
  onChange: (items: AddressItem[]) => void
  problem?: string
  disabled?: boolean
}) {
  const entry = useAddressEntry({ setting, extensionId })
  const items = JSON.stringify(entry.items)
  const report = useRef(onChange)
  useEffect(() => { report.current = onChange })
  useEffect(() => { report.current(JSON.parse(items) as AddressItem[]) }, [items])
  if (entry.account) return <div role="group" aria-label={`Choose ${kindsOf(setting, entry.account.calendars)}`} className="grid gap-3">
    <div className="flex items-center justify-between gap-3 text-sm"><Found>{`Signed in to ${entry.from}`}</Found>
      <Button variant="ghost" size="sm" disabled={disabled} onClick={entry.back}>Change</Button></div>
    <CalendarChoices setting={setting} calendars={entry.account.calendars} picked={entry.picked} onChange={entry.setPicked} room={setting.maxItems ?? 20} disabled={disabled} />
    {problem && <p role="alert" className="text-sm text-destructive-foreground">Choose at least one {itemOf(setting)}{entry.account.calendars.some(({ tasks }) => tasks) ? " or list" : ""}.</p>}
  </div>
  // Enter signs in here: the form around this one can't be sent until calendars are chosen.
  return <div className="grid gap-4" onKeyDown={event => {
    if (event.key !== "Enter" || !entry.canSignIn || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    if (!entry.signsIn) entry.signIn()
  }}>
    <AddressFields entry={entry} problem={problem} disabled={disabled} />
    {entry.signingIn && <Button variant="outline" className="justify-self-start" disabled={disabled || !entry.canSignIn} loading={entry.signsIn} onClick={entry.signIn}>Sign in</Button>}
  </div>
}

// A setting that holds a list of private links, such as calendars (HAK-555), and the calendar servers it signed in to
// (HAK-557). Haku never sends a saved link or password back, so the lists show names and hosts. Every change is saved at
// once: a link or password shouldn't sit in an unsaved draft.
import { Add01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react"
import type { V1ShownAddress } from "@haku/contracts"
import type { CalendarColor } from "@haku/contracts/v3"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { AddressFields, CalendarChoices, counted, GuideSteps, itemOf, PasswordField, signInProblem, useAddressEntry, type AddressItem } from "./address-entry"
import { CalendarSwatch } from "./calendar-color"
import type { ConnectionSetting, SavedAddressAccount, SavedConnectionSettings } from "./connection-settings"
import { useSaveIntegrationSettings } from "./data"

/** "Add a calendar". */
export const addAddressTitle = (setting: ConnectionSetting) => `Add ${/^[aeiou]/i.test(itemOf(setting)) ? "an" : "a"} ${itemOf(setting)}`

/** What is saved for the setting, as Studio was told: names and hosts, and the sign-ins. */
export function readSavedAddresses(stored: SavedConnectionSettings[string] | undefined): { items: V1ShownAddress[]; accounts: SavedAddressAccount[] } {
  if (!stored || !("value" in stored)) return { items: [], accounts: [] }
  try { return { items: JSON.parse(stored.value ?? "[]") as V1ShownAddress[], accounts: stored.accounts ?? [] } } catch { return { items: [], accounts: [] } }
}

/** The whole list to save: the saved calendars to keep, the sign-ins they use, and what's new or changed. */
export function addressList(items: readonly AddressItem[], accounts: readonly SavedAddressAccount[], added: readonly AddressItem[] = []) {
  const signIns = new Map(added.flatMap(item => "kind" in item ? [[item.id, item]] : []))
  const used = new Set([...items, ...added].flatMap(item => "kind" in item || !item.account ? [] : [item.account]))
  // An account with no calendars left is dropped, so Haku doesn't hold a password it has no use for.
  const kept = accounts.filter(({ id }) => used.has(id)).map(({ id }) => signIns.get(id) ?? { kind: "account", id })
  return JSON.stringify([...items, ...kept, ...added.filter(item => !("kind" in item) || !accounts.some(({ id }) => id === item.id))])
}

type Dialog = { phone: boolean; open: boolean; onOpenChange: (open: boolean) => void; finalFocus: () => HTMLElement | null }

/**
 * Adds to the list, by pasting a link or signing in and choosing calendars, or replaces one saved link. `save` closes
 * the dialog when it succeeds.
 */
export function AddressDialog({ setting, extensionId, replacing, accounts, room = setting.maxItems ?? 20, save, onClosed, phone, open, onOpenChange, finalFocus }: Dialog & {
  setting: ConnectionSetting
  extensionId: string
  replacing?: string
  accounts?: readonly SavedAddressAccount[]
  /** How many more the list holds. */
  room?: number
  save: (items: AddressItem[]) => Promise<unknown>
  onClosed?: () => void
}) {
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const asked = replacing ? linksOnly(setting) : setting
  const entry = useAddressEntry({ setting: asked, extensionId, replacing: Boolean(replacing), accounts })
  const saving = useMutation({ gcTime: 0, mutationFn: save, onSuccess: () => onOpenChange(false) })
  const items = JSON.stringify(entry.items), { reset } = saving
  useEffect(() => { reset() }, [items, reset])
  const dialog = { phone, open, onOpenChange, finalFocus, formId, error: saving.error, onClosed: () => { reset(); onClosed?.() } }
  // One dialog throughout, so going from signing in to choosing doesn't close and open it.
  return <SavingDialog {...dialog} initialFocus={input}
    title={entry.account ? `Choose ${itemOf(setting)}s` : replacing ? `Replace the link for ${replacing}` : addAddressTitle(setting)}
    description={entry.account ? `From ${entry.from}. Haku only reads them.` : setting.help ?? ""}
    back={entry.account && entry.back}
    ready={entry.signingIn && !entry.account ? entry.canSignIn : entry.items.length > 0} saving={saving.isPending || entry.signsIn}
    onSubmit={() => entry.signingIn && !entry.account ? entry.signIn() : saving.mutate(entry.items)}
    action={entry.account ? `Add ${entry.picked.size ? counted(setting, entry.picked.size) : `${itemOf(setting)}s`}` : entry.signingIn ? "Sign in" : replacing ? "Replace link" : `Add ${itemOf(setting)}`}>
    {entry.account
      ? <CalendarChoices setting={setting} calendars={entry.account.calendars} picked={entry.picked} onChange={entry.setPicked} room={room} disabled={saving.isPending} />
      : <AddressFields entry={entry} disabled={saving.isPending} inputRef={input} />}
  </SavingDialog>
}

/** The setting's guides for a link alone, to replace a saved link with another. */
function linksOnly(setting: ConnectionSetting): ConnectionSetting {
  const guides = setting.addresses?.guides.map(({ account, link, ...guide }) => account?.server && link ? { ...guide, field: link.field, steps: link.steps, note: link.note } : guide)
  return { ...setting, addresses: setting.addresses && { ...setting.addresses, guides: guides! } }
}

/** A dialog with one form that stays open until its change is saved. */
function SavingDialog({ back, title, description, action, destructive, formId, ready, saving, error, onSubmit, onClosed, onOpenChange, initialFocus, children, ...overlay }: Dialog & {
  /** Goes to the step before, in place of Cancel. */
  back?: () => void
  title: string; description: string; action: string; destructive?: boolean; formId: string; ready: boolean; saving: boolean; error: unknown
  onSubmit: () => void; onClosed: () => void; initialFocus?: RefObject<HTMLInputElement | null>; children?: ReactNode
}) {
  function submit(event: FormEvent) {
    event.preventDefault()
    if (ready && !saving) onSubmit()
  }
  return <ResponsiveOverlay {...overlay} title={title} description={description} initialFocus={initialFocus}
    onOpenChange={next => { if (!saving) onOpenChange(next) }} onOpenChangeComplete={next => { if (!next) onClosed() }}
    footer={<>
      <Button variant="ghost" disabled={saving} onClick={() => back ? back() : onOpenChange(false)}>{back ? "Back" : "Cancel"}</Button>
      <Button variant={destructive ? "destructive-outline" : "jade"} type="submit" form={formId} disabled={!ready} loading={saving}>{action}</Button>
    </>}>
    <form id={formId} onSubmit={submit} noValidate className="grid gap-4">
      {children}
      {Boolean(error) && <p role="alert" className="text-sm text-destructive-foreground">{problemMessage(error)}</p>}
    </form>
  </ResponsiveOverlay>
}

type Change = { kind: "add" } | { kind: "rename" | "replace" | "remove"; item: V1ShownAddress } | { kind: "choose" | "password" | "leave"; account: SavedAddressAccount }

const listCard = "overflow-hidden rounded-xl border border-haku-divider-subtle bg-card [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle"
const cardTitle = "font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase"

/** The list on the integration's Settings tab, with the accounts its calendars come from. */
export function AddressListCard({ integration, setting, provider, stored, widgets, color, phone }: {
  integration: Integration
  setting: ConnectionSetting
  provider: Pick<IntegrationProvider, "extensionId">
  /** What Haku has saved, without the links and passwords. */
  stored: SavedConnectionSettings[string] | undefined
  /** Says how many widgets show an item, by its id, or undefined for none. */
  widgets: (id: string) => string | undefined
  /** The colour widgets give an item, by its id. */
  color: (id: string) => CalendarColor | undefined
  phone: boolean
}) {
  const { items, accounts } = readSavedAddresses(stored)
  const max = setting.maxItems ?? 20
  const save = useSaveIntegrationSettings(integration.id)
  const commit = (kept: readonly AddressItem[], added?: readonly AddressItem[]) => save.mutateAsync({ [setting.key]: addressList(kept, accounts, added) })
  const [change, setChange] = useState<Change>()
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const start = (next: Change, from: HTMLElement | null) => { opener.current = from; setChange(next); setOpen(true) }
  const dialog = { phone, open, onOpenChange: setOpen, finalFocus: () => opener.current?.isConnected ? opener.current : addButton.current, onClosed: () => setChange(undefined) }
  const replaceItem = (id: string, next: Partial<V1ShownAddress> & { url?: string }) => commit(items.map(item => item.id === id ? { ...item, ...next } : item))
  const on = (account: SavedAddressAccount) => items.filter(item => item.account === account.id)

  return <div className="grid gap-6">
    <section aria-label={setting.label} className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h3 className={cardTitle}>{setting.label}</h3>
        <p className="font-mono text-xs text-haku-tertiary">{items.length} of {max}</p>
      </div>
      {items.length > 0 && <ul aria-label={setting.label} className={listCard}>
        {items.map(item => {
          const shown = color(item.id)
          return <Row key={item.id} label={item.label} lead={shown && <CalendarSwatch color={shown} className="size-2.5" />}
            note={[accounts.find(({ id }) => id === item.account)?.label ?? item.host, widgets(item.id)].filter(Boolean).join(" · ")}
            actions={[["Rename…", "rename"], ...item.account ? [] : [["Replace link…", "replace"] as const], ...!setting.required || items.length > 1 ? [["Remove…", "remove"] as const] : []]}
            onChoose={(kind, from) => start({ kind, item }, from)} />
        })}
      </ul>}
      <Button ref={addButton} variant="outline" className="justify-self-start" disabled={items.length >= max} onClick={() => start({ kind: "add" }, addButton.current)}>
        <StudioIcon icon={Add01Icon} aria-hidden />{addAddressTitle(setting)}</Button>
    </section>
    {accounts.length > 0 && <section aria-label="Accounts" className="grid gap-2">
      <h3 className={`${cardTitle} px-0.5`}>Accounts</h3>
      <ul aria-label="Accounts" className={listCard}>
        {accounts.map(account => <Row key={account.id} label={account.label} bad={account.refused}
          note={account.refused ? "Password no longer works" : `${account.username} · ${on(account).length} ${itemOf(setting)}${on(account).length === 1 ? "" : "s"}`}
          button={account.refused ? ["Replace password", "password"] : undefined}
          actions={[["Choose calendars…", "choose"], ["Replace password…", "password"], ...!setting.required || on(account).length < items.length ? [["Remove…", "leave"] as const] : []]}
          onChoose={(kind, from) => start({ kind, account }, from)} />)}
      </ul>
    </section>}
    {change?.kind === "add" && <AddressDialog {...dialog} setting={setting} extensionId={provider.extensionId ?? ""} accounts={accounts} room={max - items.length}
      save={added => commit(items, added)} />}
    {change?.kind === "replace" && <AddressDialog {...dialog} setting={setting} extensionId={provider.extensionId ?? ""}
      replacing={change.item.label} save={([next]) => replaceItem(change.item.id, { url: next && !("kind" in next) ? next.url : undefined })} />}
    {change?.kind === "rename" && <RenameDialog {...dialog} item={change.item} save={label => replaceItem(change.item.id, { label })} />}
    {change?.kind === "remove" && <RemoveDialog {...dialog} label={change.item.label}
      note={widgets(change.item.id) ? `${widgets(change.item.id)}, which stop showing it.` : change.item.account ? "" : "You can add it again with its link."}
      save={() => commit(items.filter(({ id }) => id !== change.item.id))} />}
    {change?.kind === "choose" && <ChooseDialog {...dialog} integration={integration} setting={setting} account={change.account} room={max - items.length + on(change.account).length}
      others={items.length > on(change.account).length} save={(keep, added) => commit(items.filter(item => item.account !== change.account.id || keep.has(item.id)), added)} />}
    {change?.kind === "password" && <PasswordDialog {...dialog} integration={integration} setting={setting} account={change.account}
      save={password => commit(items, [{ kind: "account", id: change.account.id, password }])} />}
    {change?.kind === "leave" && <RemoveDialog {...dialog} label={change.account.label} note={on(change.account).length === 1 ? `Its ${itemOf(setting)} goes too.` : `Its ${on(change.account).length} ${itemOf(setting)}s go too.`}
      save={() => commit(items.filter(({ account }) => account !== change.account.id))} />}
  </div>
}

function Row<Kind extends string>({ label, note, lead, bad, button, actions, onChoose }: {
  label: string; note: string; lead?: ReactNode; bad?: boolean
  /** The one thing to do now, beside the menu. */
  button?: readonly [label: string, kind: Kind]
  actions: readonly (readonly [label: string, kind: Kind])[]
  onChoose: (kind: Kind, from: HTMLElement | null) => void
}) {
  const menu = useRef<HTMLButtonElement>(null)
  return <li className="flex min-h-14 items-center gap-3 py-2 ps-3.5 pe-2">
    {lead}
    <span className="min-w-0 flex-1">
      <span className="block truncate">{label}</span>
      <span className={cn("block truncate text-xs", bad ? "text-destructive-foreground" : "text-haku-secondary")}>{note}</span>
    </span>
    {button && <Button variant="outline" size="sm" onClick={event => onChoose(button[1], event.currentTarget)}>{button[0]}</Button>}
    <Menu>
      <MenuTrigger render={<Button ref={menu} variant="ghost" size="icon-sm" className="text-haku-secondary" aria-label={`${label} options`} />}>
        <StudioIcon icon={MoreHorizontalIcon} aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        {actions.map(([text, kind]) => <MenuItem key={kind} closeOnClick variant={text === "Remove…" ? "destructive" : undefined} onClick={() => onChoose(kind, menu.current)}>{text}</MenuItem>)}
      </MenuPopup>
    </Menu>
  </li>
}

/** Picks which of a saved account's calendars Haku shows. */
function ChooseDialog({ integration, setting, account, room, others, save, ...dialog }: Dialog & {
  integration: Integration; setting: ConnectionSetting; account: SavedAddressAccount; room: number
  /** Whether the list has calendars from elsewhere, so none of these have to stay. */
  others: boolean
  save: (keep: ReadonlySet<string>, added: AddressItem[]) => Promise<unknown>; onClosed: () => void
}) {
  const formId = useId()
  const read = useQuery({
    queryKey: ["address-account", integration.id, account.id], gcTime: 0, staleTime: Infinity, retry: false, refetchOnWindowFocus: false,
    queryFn: () => studioApi.checkAddressAccount({ integrationId: integration.id, key: setting.key, account: account.id }),
  })
  const calendars = read.data?.result === "found" ? read.data.calendars : undefined
  const [changed, setPicked] = useState<ReadonlySet<string>>()
  const picked = changed ?? new Set(calendars?.filter(({ id }) => id).map(({ url }) => url))
  const chosen = calendars?.filter(({ url }) => picked.has(url)) ?? []
  const saving = useMutation({
    gcTime: 0, onSuccess: () => dialog.onOpenChange(false),
    mutationFn: () => save(new Set(chosen.flatMap(({ id }) => id ?? [])), chosen.filter(({ id }) => !id).map(({ label, url, color }) => ({ label, url, ...color ? { color } : {}, account: account.id }))),
  })
  const problem = signInProblem(read.data, read.error, guideOf(setting, account)?.account)
  return <SavingDialog {...dialog} title={`Choose ${itemOf(setting)}s`} description={`From ${account.label}. Haku only reads them.`} action={`Save ${itemOf(setting)}s`} formId={formId}
    ready={Boolean(changed) && (others || chosen.length > 0)} saving={saving.isPending} error={saving.error} onSubmit={() => saving.mutate()}>
    {calendars ? <CalendarChoices setting={setting} calendars={calendars} picked={picked} onChange={next => { setPicked(next); saving.reset() }} room={room} disabled={saving.isPending} />
      : problem ? <p role="alert" className="text-sm text-destructive-foreground">{problem}</p>
      : <p role="status" className="flex items-center gap-2 text-sm text-haku-secondary"><Spinner className="size-4" />Loading {itemOf(setting)}s…</p>}
  </SavingDialog>
}

const guideOf = (setting: ConnectionSetting, { label }: SavedAddressAccount) => setting.addresses?.guides.find(({ account }) => account?.title === label)
  ?? setting.addresses?.guides.find(({ account }) => account && !account.server)

/** Takes a new password for an account, once its server accepts it. */
function PasswordDialog({ integration, setting, account, save, ...dialog }: Dialog & {
  integration: Integration; setting: ConnectionSetting; account: SavedAddressAccount; save: (password: string) => Promise<unknown>; onClosed: () => void
}) {
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const guide = guideOf(setting, account)
  const [password, setPassword] = useState("")
  const change = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      const answer = await studioApi.checkAddressAccount({ integrationId: integration.id, key: setting.key, account: account.id, password })
      if (answer.result === "found") await save(password)
      return answer
    },
    onSuccess: answer => { if (answer.result === "found") dialog.onOpenChange(false) },
  })
  return <SavingDialog {...dialog} title={`Replace the ${account.label} password`} description="Your calendars stay as they are." action="Replace password" initialFocus={input} formId={formId}
    ready={Boolean(password)} saving={change.isPending} error={null} onSubmit={() => change.mutate()}>
    <GuideSteps steps={guide?.steps ?? []} />
    <PasswordField inputRef={input} label={guide?.account?.password ?? "Password"} note={guide?.account?.note} value={password} disabled={change.isPending}
      onChange={next => { setPassword(next); change.reset() }} problem={signInProblem(change.data, change.error, guide?.account)} />
  </SavingDialog>
}

function RenameDialog({ item, save, onClosed, ...dialog }: Dialog & { item: V1ShownAddress; save: (label: string) => Promise<unknown>; onClosed: () => void }) {
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [label, setLabel] = useState(item.label)
  const saving = useMutation({ gcTime: 0, mutationFn: save, onSuccess: () => dialog.onOpenChange(false) })
  return <SavingDialog {...dialog} title={`Rename ${item.label}`} description="" action="Rename" initialFocus={input} formId={formId}
    ready={Boolean(label.trim())} saving={saving.isPending} error={saving.error} onSubmit={() => saving.mutate(label.trim())} onClosed={onClosed}>
    <Field>
      <FieldLabel>Name</FieldLabel>
      <Input ref={input} value={label} maxLength={120} autoComplete="off" disabled={saving.isPending} onChange={event => { setLabel(event.target.value); saving.reset() }} />
    </Field>
  </SavingDialog>
}

function RemoveDialog({ label, note, save, onClosed, ...dialog }: Dialog & { label: string; note: string; save: () => Promise<unknown>; onClosed: () => void }) {
  const formId = useId()
  const saving = useMutation({ gcTime: 0, mutationFn: save, onSuccess: () => dialog.onOpenChange(false) })
  return <SavingDialog {...dialog} title={`Remove ${label}?`} action="Remove" destructive formId={formId} ready saving={saving.isPending} error={saving.error}
    description={note} onSubmit={() => saving.mutate()} onClosed={onClosed} />
}

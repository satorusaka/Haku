// A setting that holds a list of private links, such as calendars (HAK-555). A pasted link is checked by the
// extension's own code before it is saved, which also names it. Haku never sends a saved link back, so the list shows
// each one's name and host. Every change is saved at once: a link shouldn't sit in an unsaved draft.
import { Add01Icon, ArrowUpRight01Icon, CheckmarkCircle02Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons"
import { useMutation } from "@tanstack/react-query"
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react"
import { readGuideStep, readSecretAddress } from "@haku/contracts"
import type { V1ShownAddress } from "@haku/contracts"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { Spinner } from "@/components/ui/spinner"
import type { ConnectionSetting } from "./connection-settings"
import { useSaveIntegrationSettings } from "./data"

/** A link the extension's code could read, with the name to save it under. */
export type NewAddress = { label?: string; url: string }

const itemOf = (setting: ConnectionSetting) => setting.addresses?.item ?? "link"
/** "Add a calendar". */
export const addAddressTitle = (setting: ConnectionSetting) => `Add ${/^[aeiou]/i.test(itemOf(setting)) ? "an" : "a"} ${itemOf(setting)}`

export function readShownAddresses(value: string | null | undefined): V1ShownAddress[] {
  try { return JSON.parse(value ?? "[]") as V1ShownAddress[] } catch { return [] }
}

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
    problem: url && settled === url && !readSecretAddress(url) ? "This isn’t a web address."
      : answer?.result === "refused" ? answer.message : current && check.isError ? problemMessage(check.error) : undefined,
  }
}

function Step({ children }: { children: string }) {
  return readGuideStep(children).map(({ text, bold, url }, index) => url
    ? <a key={index} href={url} target="_blank" rel="noreferrer" className="text-haku-primary underline underline-offset-4">{text}<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="ms-1 inline size-3.5" /></a>
    : bold ? <b key={index} className="font-medium text-haku-primary">{text}</b> : text)
}

/** Where to find a link, the box to paste it in, and what it turned out to be. `onChange` gets it once it was found. */
export function AddressEntry({ setting, extensionId, onChange, naming = true, problem, disabled, inputRef }: {
  setting: ConnectionSetting
  extensionId: string
  onChange: (found: NewAddress | undefined) => void
  /** Whether to ask for a name when the link has none. */
  naming?: boolean
  /** Why the form can't be sent yet. */
  problem?: string
  disabled?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const guides = setting.addresses?.guides ?? []
  const [service, setService] = useState(guides[0]?.title ?? "")
  const [typed, setTyped] = useState("")
  const [name, setName] = useState("")
  const guide = guides.find(({ title }) => title === service)
  const { checking, found, problem: refused } = useAddressCheck(extensionId, setting.key, typed)
  const ready = Boolean(found)
  const label = found?.label ?? (name.trim() || undefined)
  const url = typed.trim()
  const report = useRef(onChange)
  useEffect(() => { report.current = onChange })
  useEffect(() => { report.current(ready ? { ...label ? { label } : {}, url } : undefined) }, [ready, label, url])
  const wrong = refused ?? (url ? undefined : problem)

  return <div className="grid gap-5">
    {guides.length > 1 && <ChoiceSegments aria-label="From" value={service} onChange={setService} disabled={disabled} className="w-full" itemClassName="flex-1"
      options={guides.map(({ title }) => ({ value: title, label: title }))} />}
    <ol className="grid gap-2.5 text-sm text-haku-secondary">{guide?.steps.map((step, index) => <li key={step} className="flex gap-3">
      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-haku-raised text-xs">{index + 1}</span>
      <span><Step>{step}</Step></span>
    </li>)}</ol>
    <Field invalid={Boolean(wrong)}>
      <FieldLabel>{guide?.field ?? "Address"}</FieldLabel>
      <Input ref={inputRef} name={`connection-setting-${setting.key}`} type="password" autoComplete="off" spellCheck={false} placeholder="Paste it here" value={typed}
        maxLength={2000} disabled={disabled} onChange={event => setTyped(event.target.value)} />
      {wrong ? <FieldError match>{wrong}</FieldError> : guide?.note && !url && <FieldDescription>{guide.note}</FieldDescription>}
      {checking && <p role="status" className="flex items-center gap-2 text-sm text-haku-secondary"><Spinner className="size-4" />Checking…</p>}
      {found && <p role="status" className="flex items-center gap-2 text-sm text-haku-positive">
        <StudioIcon icon={CheckmarkCircle02Icon} aria-hidden size={18} className="shrink-0" />
        {"untrusted" in found ? "Found it. Trust its certificate on the integration’s page after adding."
          : `Found ${[found.label ?? `the ${itemOf(setting)}`, found.detail].filter(Boolean).join(", ")}`}</p>}
    </Field>
    {naming && found && !found.label && <Field>
      <FieldLabel>Name</FieldLabel>
      <Input value={name} maxLength={120} autoComplete="off" disabled={disabled} onChange={event => setName(event.target.value)} />
    </Field>}
  </div>
}

type Dialog = { phone: boolean; open: boolean; onOpenChange: (open: boolean) => void; finalFocus: () => HTMLElement | null }

/** Pastes one link, for a new item or in place of a saved one. `save` closes the dialog when it succeeds. */
export function AddressDialog({ setting, extensionId, replacing, save, onClosed, phone, open, onOpenChange, finalFocus }: Dialog & {
  setting: ConnectionSetting
  extensionId: string
  replacing?: string
  save: (address: NewAddress) => Promise<unknown>
  onClosed?: () => void
}) {
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [address, setAddress] = useState<NewAddress>()
  const saving = useMutation({ gcTime: 0, mutationFn: save, onSuccess: () => onOpenChange(false) })
  const item = itemOf(setting)
  return <SavingDialog phone={phone} open={open} onOpenChange={onOpenChange} finalFocus={finalFocus} initialFocus={input}
    title={replacing ? `Replace the link for ${replacing}` : addAddressTitle(setting)} description={setting.help ?? ""}
    onClosed={() => { saving.reset(); onClosed?.() }} formId={formId} ready={Boolean(address)} saving={saving.isPending} error={saving.error}
    onSubmit={() => saving.mutate(address!)} action={replacing ? "Replace link" : `Add ${item}`}>
    <AddressEntry setting={setting} extensionId={extensionId} onChange={next => { setAddress(next); saving.reset() }} naming={!replacing}
      disabled={saving.isPending} inputRef={input} />
  </SavingDialog>
}

/** A dialog with one form that stays open until its change is saved. */
function SavingDialog({ title, description, action, destructive, formId, ready, saving, error, onSubmit, onClosed, onOpenChange, initialFocus, children, ...overlay }: Dialog & {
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
      <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant={destructive ? "destructive-outline" : "jade"} type="submit" form={formId} disabled={!ready} loading={saving}>{action}</Button>
    </>}>
    <form id={formId} onSubmit={submit} noValidate className="grid gap-4">
      {children}
      {Boolean(error) && <p role="alert" className="text-sm text-destructive-foreground">{problemMessage(error)}</p>}
    </form>
  </ResponsiveOverlay>
}

type Change = { kind: "add" } | { kind: "rename" | "replace" | "remove"; item: V1ShownAddress }

/** The list on the integration's Settings tab. */
export function AddressListCard({ integration, setting, provider, value, widgets, phone }: {
  integration: Integration
  setting: ConnectionSetting
  provider: Pick<IntegrationProvider, "extensionId">
  /** What Haku has saved, without the links. */
  value: string | null
  /** Says how many widgets show an item, by its id, or undefined for none. */
  widgets: (id: string) => string | undefined
  phone: boolean
}) {
  const items = readShownAddresses(value)
  const max = setting.maxItems ?? 20
  const save = useSaveIntegrationSettings(integration.id)
  const commit = (next: ({ id: string } | NewAddress)[]) => save.mutateAsync({ [setting.key]: JSON.stringify(next) })
  const [change, setChange] = useState<Change>()
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const start = (next: Change, from: HTMLElement | null) => { opener.current = from; setChange(next); setOpen(true) }
  const dialog = { phone, open, onOpenChange: setOpen, finalFocus: () => opener.current?.isConnected ? opener.current : addButton.current }
  const closed = () => setChange(undefined)
  const replaceItem = (id: string, next: Partial<V1ShownAddress> & { url?: string }) => commit(items.map(item => item.id === id ? { ...item, ...next } : item))

  return <section aria-label={setting.label} className="grid gap-2">
    <div className="flex items-baseline justify-between gap-3 px-0.5">
      <h3 className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">{setting.label}</h3>
      <p className="font-mono text-xs text-haku-tertiary">{items.length} of {max}</p>
    </div>
    {items.length > 0 && <ul aria-label={setting.label} className="overflow-hidden rounded-xl border border-haku-divider-subtle bg-card [&>li+li]:border-t [&>li+li]:border-haku-divider-subtle">
      {items.map(item => <AddressRow key={item.id} item={item} note={widgets(item.id)} removable={!setting.required || items.length > 1}
        onChoose={(kind, from) => start({ kind, item }, from)} />)}
    </ul>}
    <Button ref={addButton} variant="outline" className="justify-self-start" disabled={items.length >= max} onClick={() => start({ kind: "add" }, addButton.current)}>
      <StudioIcon icon={Add01Icon} aria-hidden />{addAddressTitle(setting)}</Button>
    {change?.kind === "add" && <AddressDialog {...dialog} setting={setting} extensionId={provider.extensionId ?? ""} onClosed={closed}
      save={address => commit([...items, address])} />}
    {change?.kind === "replace" && <AddressDialog {...dialog} setting={setting} extensionId={provider.extensionId ?? ""} onClosed={closed}
      replacing={change.item.label} save={({ url }) => replaceItem(change.item.id, { url })} />}
    {change?.kind === "rename" && <RenameDialog {...dialog} item={change.item} onClosed={closed} save={label => replaceItem(change.item.id, { label })} />}
    {change?.kind === "remove" && <RemoveDialog {...dialog} item={change.item} note={widgets(change.item.id)} onClosed={closed}
      save={() => commit(items.filter(({ id }) => id !== change.item.id))} />}
  </section>
}

function AddressRow({ item, note, removable, onChoose }: {
  item: V1ShownAddress; note: string | undefined; removable: boolean; onChoose: (kind: "rename" | "replace" | "remove", from: HTMLElement | null) => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  return <li className="flex min-h-14 items-center gap-3 py-2 ps-3.5 pe-2">
    <span className="min-w-0 flex-1">
      <span className="block truncate">{item.label}</span>
      <span className="block truncate text-xs text-haku-secondary">{[item.host, note].filter(Boolean).join(" · ")}</span>
    </span>
    <Menu>
      <MenuTrigger render={<Button ref={button} variant="ghost" size="icon-sm" className="text-haku-secondary" aria-label={`${item.label} options`} />}>
        <StudioIcon icon={MoreHorizontalIcon} aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem closeOnClick onClick={() => onChoose("rename", button.current)}>Rename…</MenuItem>
        <MenuItem closeOnClick onClick={() => onChoose("replace", button.current)}>Replace link…</MenuItem>
        {removable && <MenuItem closeOnClick variant="destructive" onClick={() => onChoose("remove", button.current)}>Remove…</MenuItem>}
      </MenuPopup>
    </Menu>
  </li>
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

function RemoveDialog({ item, note, save, onClosed, ...dialog }: Dialog & { item: V1ShownAddress; note: string | undefined; save: () => Promise<unknown>; onClosed: () => void }) {
  const formId = useId()
  const saving = useMutation({ gcTime: 0, mutationFn: save, onSuccess: () => dialog.onOpenChange(false) })
  return <SavingDialog {...dialog} title={`Remove ${item.label}?`} action="Remove" destructive formId={formId} ready saving={saving.isPending} error={saving.error}
    description={note ? `${note}. They show as unavailable afterwards.` : "You can add it again with its link."}
    onSubmit={() => saving.mutate()} onClosed={onClosed} />
}

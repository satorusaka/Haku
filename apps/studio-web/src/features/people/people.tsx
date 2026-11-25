import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Ellipsis, UserPlus, Users } from "lucide-react"
import { useId, useRef, useState, type FormEvent } from "react"
import { useHref } from "react-router"
import { studioApi, type Account } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useSpaces } from "@/api/queries"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { LiveShell } from "@/features/live-shell"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { peopleKeys, useAccounts } from "./data"

type Action = { kind: "invite" } | { kind: "disable" | "enable"; account: Account }

export default function People() {
  const accounts = useAccounts()
  const client = useQueryClient()
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const trigger = useRef<HTMLButtonElement | null>(null)
  const invite = useRef<HTMLButtonElement>(null)
  const people = [...(accounts.data ?? [])].sort((a, b) => a.role === b.role
    ? a.username.localeCompare(b.username) : a.role === "owner" ? -1 : 1)

  function show(next: Action, button: HTMLButtonElement) {
    if (next.kind === "invite") void client.invalidateQueries({ queryKey: keys.spaces, exact: true })
    trigger.current = button
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  const finalFocus = () => trigger.current?.isConnected ? trigger.current : invite.current
  return <LiveShell title="People" section="people">
    <PageHeader title="People" description="Invite Editors and manage access to your household.">
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button ref={invite} variant="jade" onClick={event => show({ kind: "invite" }, event.currentTarget)}><UserPlus aria-hidden />Invite Editor</Button>
        <p role="status" className={notice ? "text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
      </div>
    </PageHeader>
    {accounts.isPending ? <p role="status" className="px-4 py-4 sm:px-6 lg:px-10">Loading people…</p> :
      accounts.isError ? <EmptyState icon={<Users />} title="Couldn’t load people" description={problemMessage(accounts.error)}
        action={<Button variant="outline" onClick={() => void accounts.refetch()}>Try again</Button>} /> :
      <ul aria-label="People" className="divide-y border-y border-haku-divider-subtle">
        {people.map(account => <li key={account.id} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2 text-sm sm:px-6 lg:px-10">
          <div className="min-w-24 flex-1 wrap-anywhere">
            <p className="font-medium">{account.username}</p>
            <p className="text-xs text-haku-secondary">{account.role === "owner" ? "Owner" : "Editor"}</p>
          </div>
          <StatusBadge tone={account.active ? "positive" : "neutral"}>{account.active ? "Active" : "Disabled"}</StatusBadge>
          {account.role === "editor" && account.active && <Button variant="destructive-outline" size="sm" aria-label={`Disable ${account.username}`}
            onClick={event => show({ kind: "disable", account }, event.currentTarget)}>Disable</Button>}
          {account.role === "editor" && !account.active && <DisabledEditorActions username={account.username}
            onEnable={button => show({ kind: "enable", account }, button)} />}
        </li>)}
      </ul>}
    {action?.kind === "invite" && <InviteEditor open={open} setOpen={setOpen} onDismissed={() => setAction(null)} finalFocus={finalFocus} />}
    {action && action.kind !== "invite" && <EditorAccessDialog account={action.account} enable={action.kind === "enable"}
      open={open} setOpen={setOpen} onDismissed={() => setAction(null)} finalFocus={finalFocus}
      onDone={() => {
        setNotice(`${action.account.username} was ${action.kind === "enable" ? "re-enabled" : "disabled"}.`)
        setOpen(false)
      }} />}
  </LiveShell>
}

function DisabledEditorActions({ username, onEnable }: {
  username: string
  onEnable: (button: HTMLButtonElement) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return <Menu>
    <MenuTrigger ref={trigger} render={<Button variant="outline" size="icon-sm" aria-label={`Actions for ${username}`} />}>
      <Ellipsis aria-hidden />
    </MenuTrigger>
    <MenuPopup align="end">
      <MenuItem onClick={() => { if (trigger.current) onEnable(trigger.current) }}>Re-enable account</MenuItem>
    </MenuPopup>
  </Menu>
}

type OverlayState = {
  open: boolean
  setOpen: (open: boolean) => void
  onDismissed: () => void
  finalFocus: () => HTMLButtonElement | null
}

function InviteEditor({ open, setOpen, onDismissed, finalFocus }: OverlayState) {
  const phone = useMediaQuery("(width < 768px)")
  const spaces = useSpaces()
  const active = spaces.data?.filter(space => !space.archived) ?? []
  const [selected, setSelected] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(false)
  const [feedback, setFeedback] = useState("")
  const formId = useId()
  const pending = useRef(false)
  const field = useRef<HTMLElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const joinHref = useHref("/join")
  const spaceIds = selected.filter(id => active.some(space => space.id === id))
  const create = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.createInvitation(spaceIds),
    onSettled: () => { pending.current = false },
  })
  const revoke = useMutation({
    gcTime: 0,
    mutationFn: studioApi.revokeInvitation,
    onSuccess: () => { create.reset(); setFeedback("Invitation revoked."); setSubmitted(false) },
    onSettled: () => { pending.current = false },
  })
  const invitation = create.data
  const invitationUrl = invitation && new URL(joinHref, window.location.origin)
  if (invitationUrl) invitationUrl.hash = new URLSearchParams({ invite: invitation.code }).toString()
  const invitationLink = invitationUrl?.href
  const busy = create.isPending || revoke.isPending
  const invalid = submitted && spaceIds.length === 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !spaces.isSuccess) return
    setSubmitted(true)
    if (!spaceIds.length) return field.current?.focus()
    pending.current = true
    setFeedback("")
    revoke.reset()
    create.mutate()
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title={invitation ? "Invitation ready" : "Invite an Editor"}
    description={invitation ? "Share this one-time link privately. It opens the Studio join page with the invitation code filled in." :
      "Choose which Spaces the Editor can access when they join."}
    footer={<>
      <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{invitation ? "Done" : "Cancel"}</Button>
      {invitation ? <Button variant="destructive-outline" loading={revoke.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        revoke.mutate(invitation.id)
      }}>Revoke invitation</Button> :
        <Button variant="jade" type="submit" form={formId} loading={create.isPending} disabled={!spaces.isSuccess || !active.length}>Create invitation</Button>}
    </>}>
    {invitation ? <div className="grid gap-3">
      {invitationLink && <CopyField value={invitationLink} label="Invitation link" input={linkField} onCopy={() => {
        void copyFieldValue(invitationLink, linkField).then(copied =>
          setFeedback(copied ? "Invitation link copied." : "Link selected. Copy it to share."))
      }} />}
      <p className="text-sm text-haku-secondary">Expires {new Date(invitation.expiresAt).toLocaleString()}.</p>
      {revoke.isError && <Alert variant="error">{problemMessage(revoke.error)}</Alert>}
    </div> : <form id={formId} className="grid gap-3" onSubmit={submit}>
      {spaces.isPending && <p role="status">Loading Spaces…</p>}
      {spaces.isError && <Alert variant="error"><p>{problemMessage(spaces.error)}</p>
        <Button variant="outline" onClick={() => void spaces.refetch()}>Retry Spaces</Button></Alert>}
      {spaces.isSuccess && active.length > 0 && <fieldset className="grid gap-1" aria-describedby={invalid ? `${formId}-error` : undefined}>
        <legend className="pb-1 text-sm font-medium">Spaces</legend>
        {active.map((space, index) => <label key={space.id} className="flex min-h-10 items-center gap-3 text-sm">
          <Checkbox ref={index === 0 ? field : undefined} aria-label={space.name}
            checked={selected.includes(space.id)} disabled={busy || (!selected.includes(space.id) && spaceIds.length >= 32)}
            onCheckedChange={checked => setSelected(current => checked ? [...current, space.id] : current.filter(id => id !== space.id))} />
          <span className="wrap-anywhere">{space.name}</span>
        </label>)}
      </fieldset>}
      {invalid && <p id={`${formId}-error`} role="alert" className="text-sm text-destructive-foreground">Choose at least one Space.</p>}
      {create.isError && <Alert variant="error">{problemMessage(create.error)}</Alert>}
    </form>}
    <p role="status" className={feedback ? "mt-3 text-sm text-haku-secondary" : "sr-only"}>{feedback}</p>
  </ResponsiveOverlay>
}

function EditorAccessDialog({ account, enable, open, setOpen, onDismissed, finalFocus, onDone }: OverlayState & {
  account: Account
  enable: boolean
  onDone: () => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const change = useMutation({
    mutationFn: () => enable ? studioApi.enableEditor(account.id) : studioApi.disableEditor(account.id),
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: peopleKeys.accounts })
      client.setQueryData<Account[]>(peopleKeys.accounts, current =>
        current?.map(item => item.id === account.id ? { ...item, active: enable } : item))
      void client.invalidateQueries({ queryKey: peopleKeys.accounts })
      void client.invalidateQueries({ queryKey: peopleKeys.memberships })
      onDone()
    },
    onSettled: () => { pending.current = false },
  })

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} initialFocus={cancel} finalFocus={finalFocus}
    title={`${enable ? "Re-enable" : "Disable"} ${account.username}?`}
    description={enable ? "This Editor can sign in again and access the active Spaces they still belong to." :
      "Haku signs this Editor out and ends their access to all Spaces."}
    footer={<>
      <Button ref={cancel} variant="outline" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button variant={enable ? "jade" : "destructive-outline"} loading={change.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        change.mutate()
      }}>{enable ? "Re-enable account" : "Disable Editor"}</Button>
    </>}>
    {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
  </ResponsiveOverlay>
}

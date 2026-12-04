import { RequestError } from "@haku/browser"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  Search01Icon as SearchIcon,
  UserAdd02Icon as UserPlusIcon,
  UserMultiple02Icon as UsersIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useId, useRef, useState, type FormEvent } from "react"
import { useHref, useSearchParams } from "react-router"
import { studioApi, type HouseholdAccount, type PendingInvitation } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useSpaces } from "@/api/queries"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { SearchToolbar } from "@/components/haku/search-toolbar"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { LiveShell } from "@/features/live-shell"
import { useMediaQuery } from "@/shell/use-media-query"
import { peopleKeys, useAccounts, usePendingInvitations } from "./data"
import { PeopleRoster, type Person } from "./people-roster"

type Action = { kind: "invite" } | { kind: "disable" | "enable"; account: HouseholdAccount } |
  { kind: "revoke"; invitation: PendingInvitation; spaces: string }

export default function People() {
  const accounts = useAccounts()
  const invitations = usePendingInvitations()
  const spaces = useSpaces()
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [sort, setSort] = useState<"ascending" | "descending">("ascending")
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const trigger = useRef<HTMLButtonElement | null>(null)
  const invite = useRef<HTMLButtonElement>(null)
  const search = params.get("q") ?? ""
  const names = new Map(spaces.data?.map(space => [space.id, space.name]))
  const people: Person[] = [
    ...(accounts.data ?? []).map(account => ({
      kind: "account" as const, account, name: account.username,
      spaces: account.role === "owner" ? "All Spaces" : describeSpaces(account.spaceIds),
    })),
    ...(invitations.data ?? []).map(invitation => ({
      kind: "invitation" as const, invitation, name: "Pending invitation", spaces: describeSpaces(invitation.spaceIds),
    })),
  ]
  const visible = people.filter(person => person.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => (sort === "ascending" ? 1 : -1) * a.name.localeCompare(b.name))
  const loading = accounts.isPending || invitations.isPending
  const ownerOnly = accounts.isSuccess && invitations.isSuccess && people.every(person =>
    person.kind === "account" && person.account.role === "owner")

  function describeSpaces(ids: string[] | undefined) {
    if (!ids) return "Unavailable"
    if (!ids.length) return "No Spaces"
    if (spaces.isPending) return "Loading…"
    if (!spaces.isSuccess) return "Unavailable"
    const available = ids.flatMap(id => names.get(id) ?? []).sort((a, b) => a.localeCompare(b))
    if (available.length !== ids.length) available.push("Unavailable Space")
    return available.join(", ")
  }

  function show(next: Action, button: HTMLButtonElement) {
    if (next.kind === "invite") void client.invalidateQueries({ queryKey: keys.spaces, exact: true })
    trigger.current = button
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  function chooseAction(person: Person, button: HTMLButtonElement) {
    if (person.kind === "invitation") show({ kind: "revoke", invitation: person.invitation, spaces: person.spaces }, button)
    else show({ kind: person.account.active ? "disable" : "enable", account: person.account }, button)
  }

  function setSearch(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set("q", value)
    else next.delete("q")
    setParams(next, { replace: true })
  }

  function refresh() {
    void accounts.refetch()
    void invitations.refetch()
    void spaces.refetch()
  }

  function finish(message: string) {
    setNotice(message)
    setOpen(false)
  }

  const finalFocus = () => trigger.current?.isConnected ? trigger.current : invite.current
  const closeOverlay = () => setAction(null)
  const toggleSort = () => setSort(value => value === "ascending" ? "descending" : "ascending")
  const inviteButton = (className?: string) => <Button ref={invite} className={className} variant="jade"
    onClick={event => show({ kind: "invite" }, event.currentTarget)}><StudioIcon icon={UserPlusIcon} aria-hidden />Invite Editor</Button>

  return <LiveShell title="People" section="people">
    <PageHeader title="People" description={<p>
      The Owner and the Editors who can change displays in their Spaces.{" "}
      <a className="text-haku-secondary underline underline-offset-4 hover:text-haku-primary"
        href="https://github.com/satorusaka/Haku/blob/main/docs/decisions/ADR-015-v1-household-authority.md">Learn more</a>
    </p>}>
      {!ownerOnly && <SearchToolbar searchLabel="Search people" refreshLabel="Refresh people" sortLabel="Sort names" search={search} onSearch={setSearch} sort={sort} onSort={toggleSort}
        isRefreshing={accounts.isFetching || invitations.isFetching || spaces.isFetching} onRefresh={refresh}
        action={inviteButton("ms-auto")} />}
      <p role="status" className={notice ? "mt-3 text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
    </PageHeader>
    {loading ? <p role="status" className="px-4 py-4 sm:px-6 lg:px-10">Loading people…</p> :
      accounts.isError ? <EmptyState icon={<StudioIcon icon={UsersIcon} />} title="Couldn’t load people" description={problemMessage(accounts.error)}
        action={<Button variant="outline" onClick={refresh}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
      ownerOnly ? <EmptyState icon={<StudioIcon icon={UsersIcon} />} title="Just you so far"
        description="Invite Editors to arrange displays in the Spaces you choose." action={inviteButton()} /> : <>
        {invitations.isError && <Alert variant="error" className="mx-4 mb-4 sm:mx-6 lg:mx-10">
          Couldn’t load pending invitations. Use Refresh people to try again.
        </Alert>}
        {spaces.isError && <Alert variant="error" className="mx-4 mb-4 sm:mx-6 lg:mx-10">
          Couldn’t load Space names. Use Refresh people to try again.
        </Alert>}
        {visible.length ? <PeopleRoster people={visible} sort={sort} onSort={toggleSort} onAction={chooseAction} /> :
          <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No people match your search" description="Check the spelling or clear your search."
            action={<Button variant="outline" onClick={() => setSearch("")}>Clear search</Button>} />}
      </>}
    {action?.kind === "invite" && <InviteEditor open={open} setOpen={setOpen} onDismissed={closeOverlay} finalFocus={finalFocus} />}
    {action?.kind === "revoke" && <RevokeInvitation invitation={action.invitation} spaces={action.spaces}
      open={open} setOpen={setOpen} onDismissed={closeOverlay} finalFocus={finalFocus} onDone={finish} />}
    {action && (action.kind === "enable" || action.kind === "disable") &&
      <EditorAccessDialog account={action.account} enable={action.kind === "enable"}
        open={open} setOpen={setOpen} onDismissed={closeOverlay} finalFocus={finalFocus}
        onDone={() => finish(`${action.account.username} was ${action.kind === "enable" ? "re-enabled" : "disabled"}.`)} />}
  </LiveShell>
}

type OverlayState = {
  open: boolean
  setOpen: (open: boolean) => void
  onDismissed: () => void
  finalFocus: () => HTMLButtonElement | null
}

function InviteEditor({ open, setOpen, onDismissed, finalFocus }: OverlayState) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const spaces = useSpaces()
  const active = spaces.data?.filter(space => !space.archived) ?? []
  const [selected, setSelected] = useState<string[]>([])
  const [feedback, setFeedback] = useState("")
  const formId = useId()
  const pending = useRef(false)
  const field = useRef<HTMLButtonElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const joinHref = useHref("/join")
  const picked = active.filter(space => selected.includes(space.id))
  const items = active.map(space => ({ value: space.id, label: space.name }))
  const [issuedSpaces, setIssuedSpaces] = useState<string[]>([])
  const refreshInvitations = () => client.invalidateQueries({ queryKey: peopleKeys.invitations })
  const create = useMutation({
    gcTime: 0,
    mutationFn: (spaceIds: string[]) => studioApi.createInvitation(spaceIds),
    onSuccess: () => { void refreshInvitations() },
    onSettled: () => { pending.current = false },
  })
  const revoke = useMutation({
    gcTime: 0,
    mutationFn: studioApi.revokeInvitation,
    onSuccess: () => { create.reset(); setFeedback("Invitation revoked."); void refreshInvitations() },
    onError: error => { if (error instanceof RequestError && error.status === 404) void refreshInvitations() },
    onSettled: () => { pending.current = false },
  })
  const invitation = create.data
  const invitationUrl = invitation && new URL(joinHref, window.location.origin)
  if (invitationUrl) invitationUrl.hash = new URLSearchParams({ invite: invitation.code }).toString()
  const invitationLink = invitationUrl?.href
  const busy = create.isPending || revoke.isPending
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !spaces.isSuccess) return
    if (!picked.length) {
      setInvalid(true)
      return field.current?.focus()
    }
    pending.current = true
    setFeedback("")
    revoke.reset()
    setIssuedSpaces(picked.map(space => space.name))
    create.mutate(picked.map(space => space.id))
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title={invitation ? "Invitation ready" : "Invite an Editor"}
    description={invitation ? "Share this link privately. It works once and is shown only here." :
      "They choose their own username when they join. Editors can use every enabled resource on displays in their Spaces, including published controls where device control is on."}
    footer={<>
      {!invitation && <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>}
      {invitation ? <><Button variant="destructive-outline" loading={revoke.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        revoke.mutate(invitation.id)
      }}>Revoke invitation</Button><Button variant="jade" disabled={busy} onClick={() => setOpen(false)}>Done</Button></> :
        <Button variant="jade" type="submit" form={formId} loading={create.isPending}
          disabled={!spaces.isSuccess || !active.length}>Create invitation</Button>}
    </>}>
    {invitation ? <div className="grid gap-3">
      {invitationLink && <CopyField value={invitationLink} label="Invitation link" input={linkField} onCopy={() => {
        void copyFieldValue(invitationLink, linkField).then(copied =>
          setFeedback(copied ? "Invitation link copied." : "Link selected. Copy it to share."))
      }} />}
      <p className="wrap-anywhere text-sm text-haku-secondary">Joins {issuedSpaces.join(", ")} · expires {new Date(invitation.expiresAt).toLocaleString()}.</p>
      {revoke.isError && <Alert variant="error">{problemMessage(revoke.error)}</Alert>}
    </div> : <form id={formId} className="grid gap-3" onSubmit={submit}>
      {spaces.isPending && <p role="status">Loading Spaces…</p>}
      {spaces.isError && <Alert variant="error"><p>{problemMessage(spaces.error)}</p>
        <Button variant="outline" onClick={() => void spaces.refetch()}><StudioIcon icon={ReloadIcon} />Retry Spaces</Button></Alert>}
      {spaces.isSuccess && active.length > 0 && <Field invalid={invalid && !picked.length}>
        <FieldLabel>Spaces</FieldLabel>
        <Select multiple items={items} value={picked.map(space => space.id)} onValueChange={setSelected} disabled={busy}>
          <SelectTrigger ref={field}>
            <SelectValue placeholder="Choose Spaces">{() => picked.map(space => space.name).join(", ") || "Choose Spaces"}</SelectValue>
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            {items.map(item => <SelectItem key={item.value} value={item.value}
              disabled={picked.length >= 32 && !selected.includes(item.value)}>{item.label}</SelectItem>)}
          </SelectPopup>
        </Select>
        <FieldDescription>They can edit and publish displays in these Spaces.</FieldDescription>
        {invalid && !picked.length && <FieldError match>Choose at least one Space.</FieldError>}
      </Field>}
      {create.isError && <Alert variant="error">{problemMessage(create.error)}</Alert>}
    </form>}
    <p role="status" className={feedback ? "mt-3 text-sm text-haku-secondary" : "sr-only"}>{feedback}</p>
  </ResponsiveOverlay>
}

function EditorAccessDialog({ account, enable, open, setOpen, onDismissed, finalFocus, onDone }: OverlayState & {
  account: HouseholdAccount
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
      client.setQueryData<HouseholdAccount[]>(peopleKeys.accounts, current =>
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
      "This Editor is signed out everywhere and can no longer sign in. Pages they published stay live."}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button variant={enable ? "jade" : "destructive-outline"} loading={change.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        change.mutate()
      }}>{enable ? "Re-enable account" : "Disable Editor"}</Button>
    </>}>
    {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
  </ResponsiveOverlay>
}


function RevokeInvitation({ invitation, spaces, open, setOpen, onDismissed, finalFocus, onDone }: OverlayState & {
  invitation: PendingInvitation
  spaces: string
  onDone: (message: string) => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const revoke = useMutation({
    mutationFn: () => studioApi.revokeInvitation(invitation.id),
    onSuccess: () => finish("Invitation revoked."),
    onError: error => {
      if (error instanceof RequestError && error.status === 404) finish("This invitation is no longer pending.")
    },
    onSettled: () => { pending.current = false },
  })

  function finish(message: string) {
    client.setQueryData<PendingInvitation[]>(peopleKeys.invitations, current => current?.filter(item => item.id !== invitation.id))
    void client.invalidateQueries({ queryKey: peopleKeys.invitations })
    onDone(message)
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} initialFocus={cancel} finalFocus={finalFocus}
    title="Revoke this invitation?" description={`The link for ${spaces} will stop working.`}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={revoke.isPending} onClick={() => setOpen(false)}>Cancel</Button>
      <Button variant="destructive-outline" loading={revoke.isPending} onClick={() => {
        if (pending.current) return
        pending.current = true
        revoke.mutate()
      }}>Revoke invitation</Button>
    </>}>
    {revoke.isError && <Alert variant="error">{problemMessage(revoke.error)}</Alert>}
  </ResponsiveOverlay>
}

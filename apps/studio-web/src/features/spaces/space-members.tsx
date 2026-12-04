import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  UserAdd02Icon as UserPlusIcon,
  UserMinus02Icon,
  UserMultiple02Icon as UsersIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { Link } from "react-router"
import { studioApi, type Account, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { peopleKeys } from "@/features/people/data"
import { lastSeenLabel } from "@/lib/display-profile"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import type { useSpaceMembers } from "./space-detail-data"
import { spaceDate, SpaceRoster, SpaceRowAction } from "./space-roster"

type MemberAction = { kind: "add" } | { kind: "remove"; account: Account }

export function SpaceMembers({ space, roster }: { space: Space; roster: ReturnType<typeof useSpaceMembers> }) {
  const phone = useMediaQuery("(width < 768px)")
  const { accounts, memberships, active, available } = roster
  const client = useQueryClient()
  const [action, setAction] = useState<MemberAction | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const [selection, setSelection] = useState<string | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const pending = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const options = available.map(account => ({ value: account.id, label: account.username }))
  const selected = available.find(account => account.id === selection)
  const change = useMutation({
    mutationFn: ({ account, remove }: { account: Account; remove: boolean }) => remove
      ? studioApi.removeSpaceMember(space.id, account.id) : studioApi.assignSpaceMember(space.id, account.id),
    onSuccess: async (_, { account, remove }) => {
      await client.cancelQueries({ queryKey: peopleKeys.members(space.id) })
      client.setQueryData<Awaited<ReturnType<typeof studioApi.spaceMembers>>>(peopleKeys.members(space.id), current => {
        const others = (current ?? []).filter(member => member.userId !== account.id)
        return remove ? others : [...others, { spaceId: space.id, userId: account.id }]
      })
      void client.invalidateQueries({ queryKey: peopleKeys.members(space.id) })
      void client.invalidateQueries({ queryKey: peopleKeys.accounts })
      setNotice(remove ? `Removed ${account.username} from ${space.name}.` : `Added ${account.username} to ${space.name}.`)
      setOpen(false)
    },
    onSettled: () => { pending.current = false },
  })

  function show(next: MemberAction, button: HTMLButtonElement | null) {
    change.reset()
    trigger.current = button
    setNotice("")
    setSelection(null)
    setAction(next)
    setOpen(true)
  }

  function submit(account: Account, remove: boolean) {
    if (pending.current) return
    pending.current = true
    change.mutate({ account, remove })
  }

  const ready = accounts.isSuccess && memberships.isSuccess
  const refresh = () => { void accounts.refetch(); void memberships.refetch() }
  return <>
    <SpaceRoster label="Space members" primaryLabel="Member" items={ready ? active : []}
      searchLabel="Search members" refreshLabel="Refresh members" refreshing={accounts.isFetching || memberships.isFetching}
      onRefresh={refresh} action={<Button ref={addButton} variant="jade" className="ms-auto" disabled={!ready}
        onClick={event => show({ kind: "add" }, event.currentTarget)}><StudioIcon icon={UserPlusIcon} aria-hidden />Add member</Button>}
      renderName={account => <>
          <p className="font-medium">{account.username}</p>
          {account.role === "owner" && <p className="text-xs text-haku-secondary">You</p>}
        </>}
      columns={[
        { label: "Role", width: "w-[14%]", render: account => account.role === "owner" ? "Owner" : "Editor" },
        { label: "Joined", width: "w-[16%]", render: account => spaceDate(account.joinedAt) },
        { label: "Last active", width: "w-[19%]", render: account => account.lastSeenAt
          ? <time dateTime={account.lastSeenAt} title={lastSeenLabel(account.lastSeenAt)}>{spaceDate(account.lastSeenAt)}</time> : "—" },
      ]}
      renderStatus={() => <StatusBadge tone="positive">Active</StatusBadge>}
      renderActions={account => account.role === "editor" && <SpaceRowAction name={account.username} label="Remove member" icon={UserMinus02Icon}
        onSelect={button => show({ kind: "remove", account }, button)} />}>
      <p role="status" className={notice ? "px-4 pb-3 text-sm text-haku-secondary sm:px-6 lg:px-10" : "sr-only"}>{notice}</p>
      {accounts.isPending || memberships.isPending ? <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading members…</p> :
        accounts.isError || memberships.isError ? <EmptyState icon={<StudioIcon icon={UsersIcon} />} title="Couldn’t load members"
          description={problemMessage(accounts.error ?? memberships.error)}
          action={<Button variant="outline" onClick={refresh}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
          !active.length && <EmptyState icon={<StudioIcon icon={UsersIcon} />} title="No members yet" description="Members assigned to this Space will appear here." />}
    </SpaceRoster>
    {action && <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
      onOpenChangeComplete={next => { if (!next) setAction(null) }}
      initialFocus={action.kind === "remove" ? cancel : undefined}
      finalFocus={() => trigger.current?.isConnected ? trigger.current : addButton.current}
      title={action.kind === "add" ? `Add a member to ${space.name}` : `Remove ${action.account.username}?`}
      description={action.kind === "add" ? `Members can edit and publish every display in ${space.name}.` :
        `This Editor loses access to ${space.name} and its displays and resources.`}
      footer={<>
        <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
        {action.kind === "remove" ? <Button variant="destructive-outline" loading={change.isPending}
          onClick={() => submit(action.account, true)}>Remove member</Button> :
          <Button variant="jade" disabled={!selected} loading={change.isPending}
            onClick={() => { if (selected) submit(selected, false) }}>Add member</Button>}
      </>}>
      {action.kind === "add" && <Field>
        <FieldLabel>Editor</FieldLabel>
        <Select items={options} value={selection} onValueChange={setSelection} disabled={!options.length || change.isPending}>
          <SelectTrigger className="w-full"><SelectValue placeholder={options.length ? "Choose an Editor" : "No available Editors"} /></SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            {options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
          </SelectPopup>
        </Select>
        <FieldDescription>To add someone new, invite them from <Link className="underline" to="/people">People</Link>.</FieldDescription>
      </Field>}
      {change.isError && <Alert className="mt-3" variant="error">{problemMessage(change.error)}</Alert>}
    </ResponsiveOverlay>}
  </>
}

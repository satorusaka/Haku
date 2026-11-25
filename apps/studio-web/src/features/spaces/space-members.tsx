import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { UserPlus, Users } from "lucide-react"
import { useRef, useState } from "react"
import { Link } from "react-router"
import { studioApi, type Account, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { peopleKeys, useAccounts } from "@/features/people/data"
import { useMediaQuery } from "@/shell/use-media-query"

type MemberAction = { kind: "add" } | { kind: "remove"; account: Account }

export function SpaceMembers({ space }: { space: Space }) {
  const phone = useMediaQuery("(width < 768px)")
  const accounts = useAccounts()
  const members = useQuery({ queryKey: peopleKeys.members(space.id), queryFn: ({ signal }) => studioApi.spaceMembers(space.id, signal) })
  const client = useQueryClient()
  const [action, setAction] = useState<MemberAction | null>(null)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState("")
  const addButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const pending = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const memberIds = new Set(members.data?.map(member => member.userId))
  const enabled = [...(accounts.data ?? [])].filter(account => account.active)
    .sort((a, b) => a.role === b.role ? a.username.localeCompare(b.username) : a.role === "owner" ? -1 : 1)
  const visible = enabled.filter(account => account.role === "owner" || memberIds.has(account.id))
  const available = enabled.filter(account => account.role === "editor" && !memberIds.has(account.id))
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

  function show(next: MemberAction, button: HTMLButtonElement) {
    change.reset()
    trigger.current = button
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  function submit(account: Account, remove: boolean) {
    if (pending.current) return
    pending.current = true
    change.mutate({ account, remove })
  }

  if (accounts.isPending || members.isPending) return <p role="status" className="px-4 py-6 sm:px-6 lg:px-10">Loading Members…</p>
  if (accounts.isError || members.isError) return <EmptyState icon={<Users />} title="Couldn’t load Members"
    description={problemMessage(accounts.error ?? members.error)}
    action={<Button variant="outline" onClick={() => { void accounts.refetch(); void members.refetch() }}>Try again</Button>} />
  return <>
    <div className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-6 lg:px-10">
      <Button ref={addButton} variant="jade" onClick={event => show({ kind: "add" }, event.currentTarget)}><UserPlus aria-hidden />Add member</Button>
      <p role="status" className={notice ? "text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
    </div>
    <ul aria-label="Space members" className="divide-y border-y border-haku-divider-subtle">
      {visible.map(account => <li key={account.id} className="flex min-h-14 items-center gap-3 px-4 py-2 text-sm sm:px-6 lg:px-10">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <p className="font-medium">{account.username}</p>
          <p className="text-xs text-haku-secondary">{account.role === "owner" ? "Owner" : "Editor"}</p>
        </div>
        {account.role === "editor" && <Button size="sm" variant="destructive-outline" aria-label={`Remove ${account.username}`}
          onClick={event => show({ kind: "remove", account }, event.currentTarget)}>Remove</Button>}
      </li>)}
    </ul>
    {action && <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) setOpen(next) }}
      onOpenChangeComplete={next => { if (!next) setAction(null) }}
      initialFocus={action.kind === "remove" ? cancel : undefined}
      finalFocus={() => trigger.current?.isConnected ? trigger.current : addButton.current}
      title={action.kind === "add" ? "Add member" : `Remove ${action.account.username}?`}
      description={action.kind === "add" ? `Choose an Editor to give access to ${space.name}.` :
        `This Editor loses access to ${space.name} and its displays and resources.`}
      footer={<>
        <Button ref={cancel} variant="outline" disabled={change.isPending} onClick={() => setOpen(false)}>Cancel</Button>
        {action.kind === "remove" && <Button variant="destructive-outline" loading={change.isPending}
          onClick={() => submit(action.account, true)}>Remove member</Button>}
      </>}>
      {action.kind === "add" && (available.length ? <ul aria-label="Available Editors" className="divide-y">
        {available.map(account => <li key={account.id} className="flex min-h-12 items-center gap-3 py-2 text-sm">
          <span className="min-w-0 flex-1 wrap-anywhere">{account.username}</span>
          <Button variant="outline" size="sm" aria-label={`Add ${account.username}`} disabled={change.isPending}
            loading={change.isPending && change.variables?.account.id === account.id} onClick={() => submit(account, false)}>Add</Button>
        </li>)}
      </ul> : <p className="text-sm text-haku-secondary">Invite an Editor from <Link className="underline" to="/people">People</Link> to add another member.</p>)}
      {change.isError && <Alert className="mt-3" variant="error">{problemMessage(change.error)}</Alert>}
    </ResponsiveOverlay>}
  </>
}

import {
  ArrowDown02Icon as ArrowDownIcon,
  ArrowUp02Icon as ArrowUpIcon,
  MailRemove01Icon,
  UserBlock01Icon,
  UserCheck01Icon,
} from "@hugeicons/core-free-icons"
import { Avatar, AvatarPlaceholder } from "@/components/haku/avatar"
import { StudioIcon } from "@/components/haku/icon"
import { useRef } from "react"
import type { HouseholdAccount, PendingInvitation } from "@/api/client"
import { ActionMenu } from "@/components/haku/action-menu"
import { Button } from "@/components/ui/button"
import { MenuItem } from "@/components/ui/menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shell/status-badge"

export type Person = {
  name: string
  spaces: string
} & ({ kind: "account"; account: HouseholdAccount } | { kind: "invitation"; invitation: PendingInvitation })

type Sort = "ascending" | "descending"

const column = "font-mono text-xs font-normal uppercase tracking-[0.1em] text-haku-tertiary"
const cell = "whitespace-normal wrap-anywhere text-haku-secondary"

export function PeopleRoster({ people, sort, onSort, onAction }: {
  people: Person[]
  sort: Sort
  onSort: () => void
  onAction: (person: Person, button: HTMLButtonElement) => void
}) {
  return <>
    <Table aria-label="People" render={<div className="hidden md:block" />}
      className="table-fixed border-separate border-spacing-0 border-t border-haku-divider-subtle text-left">
      <TableHeader className="bg-haku-raised [&_th]:h-14 [&_th]:border-b [&_th]:border-haku-divider-subtle">
        <TableRow>
          <TableHead scope="col" aria-sort={sort} className="w-[27%] ps-6 lg:w-[40%] lg:ps-10">
            <Button variant="ghost" size="sm" className={cn("-ms-2.5", column)} onClick={onSort}>
              Name {sort === "ascending" ? <StudioIcon icon={ArrowUpIcon} aria-hidden /> : <StudioIcon icon={ArrowDownIcon} aria-hidden />}
            </Button>
          </TableHead>
          <TableHead scope="col" className={cn("w-[12%]", column)}>Role</TableHead>
          <TableHead scope="col" className={cn("w-[24%] lg:w-[17%]", column)}>Spaces</TableHead>
          <TableHead scope="col" className={cn("w-[15%] lg:w-[12%]", column)}>Sign-in</TableHead>
          <TableHead scope="col" className={cn("w-[13%] lg:w-[11%]", column)}>Status</TableHead>
          <TableHead scope="col" className="pe-6 text-end lg:pe-10"><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="[&_td]:h-14 [&_td]:border-b [&_td]:border-haku-divider-subtle">
        {people.map(person => <TableRow key={personId(person)}>
          <TableCell className="whitespace-normal wrap-anywhere ps-6 lg:ps-10">
            <div className="flex items-center gap-3"><PersonAvatar person={person} /><div className="min-w-0"><PersonName person={person} /></div></div>
          </TableCell>
          <TableCell className={cell}>{role(person)}</TableCell>
          <TableCell className={cell}>{person.spaces}</TableCell>
          <TableCell className={cn(cell, "font-mono text-xs")}>{signIn(person)}</TableCell>
          <TableCell><PersonStatus person={person} /></TableCell>
          <TableCell className="pe-6 text-end lg:pe-10"><PersonMenu person={person} onAction={onAction} /></TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
    <ul aria-label="People" className="divide-y border-y border-haku-divider-subtle md:hidden">
      {people.map(person => <li key={personId(person)} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 text-sm sm:px-6">
        <div className="flex min-w-0 gap-3 wrap-anywhere">
          <PersonAvatar person={person} />
          <div className="min-w-0">
            <PersonName person={person} />
            <p className="text-xs text-haku-secondary">{role(person)}{person.kind === "account" && ` · ${signIn(person)}`}</p>
          </div>
        </div>
        <div className="flex items-center gap-2"><PersonStatus person={person} /><PersonMenu person={person} onAction={onAction} /></div>
        <p className="col-span-full min-w-0 ps-11 wrap-anywhere text-xs text-haku-secondary">{person.spaces}</p>
      </li>)}
    </ul>
  </>
}

function personId(person: Person) {
  return person.kind === "account" ? `account:${person.account.id}` : `invitation:${person.invitation.id}`
}

function role(person: Person) {
  return person.kind === "account" && person.account.role === "owner" ? "Owner" : "Editor"
}

function signIn(person: Person) {
  if (person.kind === "invitation") return "—"
  return person.account.oidcLinked ? "Local · OIDC" : "Local"
}

function PersonAvatar({ person }: { person: Person }) {
  return person.kind === "account" ? <Avatar username={person.account.username} disabled={!person.account.active} /> : <AvatarPlaceholder />
}

function PersonName({ person }: { person: Person }) {
  return <>
    <span className="font-medium">{person.name}</span>
    {person.kind === "invitation" && <span className="block text-xs text-haku-secondary">
      Expires <time dateTime={person.invitation.expiresAt}>{new Date(person.invitation.expiresAt).toLocaleString(undefined, {
        dateStyle: "medium", timeStyle: "short",
      })}</time>
    </span>}
    {person.kind === "account" && person.account.role === "owner" && <span className="block text-xs text-haku-secondary">You</span>}
  </>
}

function PersonStatus({ person }: { person: Person }) {
  if (person.kind === "invitation") return <StatusBadge tone="warning">Invited</StatusBadge>
  return <StatusBadge tone={person.account.active ? "positive" : "neutral"}>{person.account.active ? "Active" : "Disabled"}</StatusBadge>
}

function PersonMenu({ person, onAction }: {
  person: Person
  onAction: (person: Person, button: HTMLButtonElement) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  if (person.kind === "account" && person.account.role === "owner") return null
  const action = person.kind === "invitation" ? "revoke" : person.account.active ? "disable" : "enable"
  const label = { revoke: "Revoke invitation", disable: "Disable Editor", enable: "Re-enable account" }[action]
  const icon = { revoke: MailRemove01Icon, disable: UserBlock01Icon, enable: UserCheck01Icon }[action]
  const menuLabel = person.kind === "invitation" ? `Actions for invitation to ${person.spaces}` : `Actions for ${person.name}`
  return <ActionMenu label={menuLabel} triggerRef={trigger}>
    <MenuItem variant={action === "enable" ? "default" : "destructive"}
      onClick={() => { if (trigger.current) onAction(person, trigger.current) }}>
      <StudioIcon icon={icon} />{label}
    </MenuItem>
  </ActionMenu>
}

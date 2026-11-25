import { useQueries } from "@tanstack/react-query"
import {
  ArrowDown02Icon as ArrowDownIcon,
  ArrowRight02Icon,
  ArrowUp02Icon as ArrowUpIcon,
  Home01Icon as HomeIcon,
  Search01Icon as SearchIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { studioApi, type Space } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useSpaces } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { SearchToolbar } from "@/components/haku/search-toolbar"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { integrationKeys } from "@/features/integrations/data"
import { LiveShell } from "@/features/live-shell"
import { useAccounts, usePendingInvitations } from "@/features/people/data"
import { useIsOwner } from "@/session/session"
import { StatusBadge } from "@/shell/status-badge"
import { ManageSpace } from "./space-actions"

const column = "font-mono text-xs font-normal uppercase tracking-[0.1em] text-haku-tertiary"
const cell = "whitespace-normal wrap-anywhere text-haku-secondary"

export function Spaces() {
  const spaces = useSpaces()
  const owner = useIsOwner()
  const accounts = useAccounts(owner)
  const invitations = usePendingInvitations(owner)
  const [params, setParams] = useSearchParams()
  const heading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const search = params.get("q") ?? ""
  const [sort, setSort] = useState<"ascending" | "descending">("ascending")
  const active = spaces.data?.filter(space => !space.archived) ?? []
  const onlyDefault = owner && spaces.isSuccess && active.length === 1 && active[0]?.isDefault === true
  const displayLists = useQueries({ queries: active.map(space => ({
    queryKey: keys.displays(space.id), queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.displays(space.id, signal),
    enabled: !onlyDefault,
  })) })
  const resourceLists = useQueries({ queries: active.map(space => ({
    queryKey: integrationKeys.spaceResources(space.id), queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.spaceResources(space.id, signal),
    enabled: !onlyDefault,
  })) })
  const activeIds = new Set(active.map(space => space.id))
  const invitedSpaces = new Set((invitations.data ?? [])
    .filter(invitation => invitation.spaceIds.every(id => activeIds.has(id))).flatMap(invitation => invitation.spaceIds))
  const memberDataReady = accounts.isSuccess && accounts.data.every(account =>
    !account.active || account.role === "owner" || account.spaceIds !== undefined)
  const rows = active.map((space, index) => {
    const displays = displayLists[index]
    const shared = resourceLists[index]
    const members = accounts.data?.filter(account => account.active && (account.role === "owner" || account.spaceIds?.includes(space.id)))
      .sort((a, b) => a.role === b.role ? a.username.localeCompare(b.username) : a.role === "owner" ? -1 : 1)
    const displayCount = displays?.isSuccess ? displays.data.filter(display => !display.archived).length : undefined
    return {
      space,
      note: space.isDefault ? "Default Space" : owner && invitedSpaces.has(space.id) ? "Invitation pending" : undefined,
      displays: displayCount === undefined ? displays?.isError ? "Unavailable" : "Loading…" :
        `${displayCount} ${displayCount === 1 ? "display" : "displays"}`,
      members: memberDataReady ? members?.map(member => member.username).join(", ") || "—" :
        accounts.isPending ? "Loading…" : "Unavailable",
      sharedCount: shared?.isSuccess ? shared.data.length : undefined,
      sharedState: shared?.isError ? "Unavailable" : "Loading…",
    }
  }).filter(({ space }) => space.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => (sort === "ascending" ? 1 : -1) * a.space.name.localeCompare(b.space.name))
  const someDetailsFailed = displayLists.some(query => query.isError) || resourceLists.some(query => query.isError)
    || (owner && (accounts.isError || invitations.isError))
  const refreshing = spaces.isFetching || displayLists.some(query => query.isFetching)
    || resourceLists.some(query => query.isFetching) || (owner && (accounts.isFetching || invitations.isFetching))

  function setSearch(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set("q", value)
    else next.delete("q")
    setParams(next, { replace: true })
  }

  function refresh() {
    void spaces.refetch()
    for (const query of [...displayLists, ...resourceLists]) void query.refetch()
    if (owner) {
      void accounts.refetch()
      void invitations.refetch()
    }
  }

  const toggleSort = () => setSort(value => value === "ascending" ? "descending" : "ascending")
  return <LiveShell title="Spaces" section="spaces">
    <PageHeader title="Spaces" headingRef={heading} description={<p>
      Group displays, the people who edit them and the resources they can use.{" "}
      <a className="text-haku-secondary underline underline-offset-4 hover:text-haku-primary"
        href="https://github.com/satorusaka/Haku/blob/main/docs/decisions/ADR-015-v1-household-authority.md">Learn more</a>
    </p>}>
      {!onlyDefault && (active.length > 0 || !spaces.isSuccess) &&
        <SearchToolbar searchLabel="Search Spaces" refreshLabel="Refresh Spaces" sortLabel="Sort Spaces"
          search={search} onSearch={setSearch} inputRef={searchInput} isRefreshing={refreshing} onRefresh={refresh}
          sort={sort} onSort={toggleSort} action={owner && <ManageSpace className="ms-auto" />} />}
    </PageHeader>
    {spaces.isPending ? <p role="status" className="px-4 py-4 sm:px-6 lg:px-10">Loading Spaces…</p> :
      spaces.isError ? <EmptyState icon={<StudioIcon icon={HomeIcon} />} title="Couldn’t load Spaces" description={problemMessage(spaces.error)}
        action={<Button variant="outline" onClick={refresh}><StudioIcon icon={ReloadIcon} />Try again</Button>} /> :
      onlyDefault ? <EmptyState icon={<StudioIcon icon={HomeIcon} />} title="Only the default Space so far"
        description="Add a Space for each room or household you want to manage separately."
        action={<div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-start sm:h-auto sm:min-h-8"
            render={<Link to={spaceHref(active[0]!)} />}>
            <span className="min-w-0 wrap-anywhere">Open {active[0]!.name}</span><StudioIcon icon={ArrowRight02Icon} />
          </Button>
          <ManageSpace />
        </div>} /> :
      !active.length ? <EmptyState icon={<StudioIcon icon={HomeIcon} />} title="No Spaces available"
        description={owner ? "Create a Space to group your displays and shared resources." : "Ask the Owner to add you to a Space."}
        action={owner && <ManageSpace />} /> :
      <>
        {someDetailsFailed && <Alert variant="error" className="mx-4 mb-4 sm:mx-6 lg:mx-10">
          Some Space details couldn’t load. Use Refresh Spaces to try again.
        </Alert>}
        {rows.length ? <>
          <Table aria-label="Spaces" render={<div className="hidden md:block" />}
            className="table-fixed border-separate border-spacing-0 border-t border-haku-divider-subtle text-left">
            <TableHeader className="bg-haku-raised [&_th]:h-14 [&_th]:border-b [&_th]:border-haku-divider-subtle">
              <TableRow>
                <TableHead scope="col" aria-sort={sort} className="ps-6 lg:ps-10">
                  <Button variant="ghost" size="sm" className={`-ms-2.5 ${column}`} onClick={toggleSort}>
                    Space {sort === "ascending" ? <StudioIcon icon={ArrowUpIcon} aria-hidden /> : <StudioIcon icon={ArrowDownIcon} aria-hidden />}
                  </Button>
                </TableHead>
                <TableHead scope="col" className={`w-[14%] ${column}`}>Displays</TableHead>
                {owner && <TableHead scope="col" className={`w-[23%] lg:w-[16%] ${column}`}>Members</TableHead>}
                <TableHead scope="col" className={`w-[12%] ${column}`}>Shared</TableHead>
                <TableHead scope="col" className={`w-[14%] ${column}`}>Status</TableHead>
                {owner && <TableHead scope="col" className="w-[72px] pe-6 text-end lg:w-[80px] lg:pe-10">
                  <span className="sr-only">Actions</span>
                </TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className="[&_td]:h-14 [&_td]:border-b [&_td]:border-haku-divider-subtle">
              {rows.map(row => <TableRow key={row.space.id}>
                <TableCell className="whitespace-normal wrap-anywhere ps-6 lg:ps-10"><SpaceName {...row} /></TableCell>
                <TableCell className={cell}>{row.displays}</TableCell>
                {owner && <TableCell className={cell}>{row.members}</TableCell>}
                <TableCell className={cell}>{row.sharedCount ?? row.sharedState}</TableCell>
                <TableCell><StatusBadge tone="positive">Active</StatusBadge></TableCell>
                {owner && <TableCell className="pe-6 text-end lg:pe-10"><ManageSpace space={row.space} inList archiveFocus={heading} /></TableCell>}
              </TableRow>)}
            </TableBody>
          </Table>
          <ul aria-label="Spaces" className="divide-y border-y border-haku-divider-subtle md:hidden">
            {rows.map(row => <li key={row.space.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 text-sm sm:px-6">
              <div className="min-w-0 wrap-anywhere"><SpaceName {...row} /></div>
              <div className="flex items-center gap-2"><StatusBadge tone="positive">Active</StatusBadge>
                {owner && <ManageSpace space={row.space} inList archiveFocus={heading} />}
              </div>
              <p className="col-span-full min-w-0 wrap-anywhere text-xs text-haku-secondary">
                {row.displays} · {row.sharedCount === undefined ? `Shared resources: ${row.sharedState.toLowerCase()}` : `${row.sharedCount} shared`}
                {owner && ` · ${row.members}`}
              </p>
            </li>)}
          </ul>
        </> : <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No Spaces match your search"
          description="Check the spelling or clear your search."
          action={<Button variant="outline" onClick={() => { setSearch(""); searchInput.current?.focus() }}>Clear search</Button>} />}
      </>}
  </LiveShell>
}

function spaceHref(space: Space) {
  return `/spaces/${space.id}`
}

function SpaceName({ space, note }: { space: Space; note?: string }) {
  return <>
    <Link to={spaceHref(space)} className="font-medium underline-offset-4 hover:underline">{space.name}</Link>
    {note && <p className="text-xs text-haku-secondary">{note}</p>}
  </>
}

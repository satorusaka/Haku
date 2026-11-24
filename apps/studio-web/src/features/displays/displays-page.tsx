import { useMemo, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { Add01Icon, InformationCircleIcon, MoreVerticalIcon, QrCodeIcon, Tv01Icon } from "@hugeicons/core-free-icons"

import type { Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useFleet } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { OwnerAction } from "@/components/haku/owner-only"
import { PageHeader } from "@/components/haku/page-header"
import { Toolbar } from "@/components/haku/toolbar"
import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { NewDisplayDialog } from "@/features/displays/new-display-dialog"
import { PairDialog } from "@/features/displays/pair-dialog"
import { PublishedBadge } from "@/features/displays/display-status"
import { LiveShell } from "@/features/live-shell"
import { relativeTime } from "@/lib/format"
import { useIsOwner } from "@/session/session"
import { DataTable, type Column } from "@/templates/data-table"
import { TablePage } from "@/templates/pages"

const LEARN_MORE = "https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md"

/** F1 · Displays (N1 on phones): every display the actor can see, with a Space column and filter. */
export function DisplaysPage() {
  const fleet = useFleet()
  const isOwner = useIsOwner()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [pairing, setPairing] = useState<Display | null>(null)

  const query = params.get("q") ?? ""
  const requestedSpace = params.get("space")
  const spaceFilter = fleet.spaces.some(space => space.id === requestedSpace) ? requestedSpace : null
  const spaceNames = useMemo(() => new Map(fleet.spaces.map(space => [space.id, space.name])), [fleet.spaces])
  const spaceName = (id: string) => spaceNames.get(id) ?? "—"

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const visible = fleet.displays.filter(
    display =>
      (!spaceFilter || display.spaceId === spaceFilter) && display.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  )
  const filtered = Boolean(query.trim() || spaceFilter)
  const state = fleet.error
    ? "error"
    : fleet.pending
      ? "loading"
      : fleet.displays.length === 0
        ? "empty"
        : visible.length === 0
          ? "no-results"
          : "ready"

  const columns: Column<Display>[] = [
    {
      id: "name",
      header: "Name",
      className: "w-[40%]",
      sortValue: d => d.name,
      cell: d => (
        <Link to={`/displays/${d.id}`} className="block truncate rounded-sm underline-offset-4 hover:underline focus-ring">
          {d.name}
        </Link>
      ),
    },
    { id: "space", header: "Space", sortValue: d => spaceName(d.spaceId), cell: d => <span className="block truncate">{spaceName(d.spaceId)}</span> },
    {
      id: "published",
      header: "Published",
      sortValue: d => (d.activeRevisionId ? 0 : 1),
      cell: d => <PublishedBadge activeRevisionId={d.activeRevisionId} />,
    },
    {
      id: "last-seen",
      header: "Last seen",
      sortValue: d => (d.lastSeenAt ? -new Date(d.lastSeenAt).getTime() : Number.MAX_SAFE_INTEGER),
      cell: d => <span className="block truncate text-text-secondary">{relativeTime(d.lastSeenAt)}</span>,
    },
  ]

  const newDisplay = (
    <OwnerAction action="create displays">
      <Button onClick={() => setCreating(true)}>
        <Icon icon={Add01Icon} />
        New display
      </Button>
    </OwnerAction>
  )

  const spaceSelect =
    fleet.spaces.length > 1 ? (
      <Select
        items={[{ value: "all", label: "All Spaces" }, ...fleet.spaces.map(space => ({ value: space.id, label: space.name }))]}
        value={spaceFilter ?? "all"}
        onValueChange={value => setParam("space", value && value !== "all" ? String(value) : null)}
      >
        <SelectTrigger aria-label="Filter by Space" className="w-full md:w-48">
          <span className="text-text-secondary">Space:</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Spaces</SelectItem>
          {fleet.spaces.map(space => (
            <SelectItem key={space.id} value={space.id}>
              {space.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null

  return (
    <LiveShell crumbs={[{ label: "Haku" }, { label: "Displays" }]}>
      <TablePage
        header={
          <PageHeader
            title="Displays"
            description="Screens you pair with Haku. Each display belongs to one Space."
            learnMoreHref={LEARN_MORE}
          />
        }
        toolbar={
          state === "empty" ? null : (
            <Toolbar
              search={{ value: query, onChange: value => setParam("q", value || null), placeholder: "Search displays", label: "Search displays" }}
              filters={spaceSelect ?? undefined}
              activeFilters={spaceFilter ? 1 : 0}
              onRefresh={() => void fleet.refetch()}
              refreshing={fleet.fetching && !fleet.pending}
              primary={newDisplay}
            />
          )
        }
      >
        <DataTable
          label="Displays"
          columns={columns}
          rows={visible}
          rowKey={d => d.id}
          state={state}
          initialSort={{ id: "name", direction: "ascending" }}
          rowActions={d => (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-m" aria-label={`Actions for ${d.name}`} />}>
                <Icon icon={MoreVerticalIcon} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => navigate(`/displays/${d.id}`)}>
                  <Icon icon={InformationCircleIcon} />
                  View display details
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!isOwner} onClick={() => setPairing(d)}>
                  <Icon icon={QrCodeIcon} />
                  <span className="flex-1">Pair display</span>
                  {isOwner ? null : <span className="text-studio-caption">Owner only</span>}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          mobileRow={d => ({
            title: d.name,
            meta: `${spaceName(d.spaceId)} · ${relativeTime(d.lastSeenAt)}`,
            status: <PublishedBadge activeRevisionId={d.activeRevisionId} />,
            to: `/displays/${d.id}`,
          })}
          emptyState={
            state === "error" ? (
              <EmptyState
                variant="error"
                title="Couldn’t load displays"
                description={problemMessage(fleet.error)}
                action={
                  <Button variant="secondary" onClick={() => void fleet.refetch()} loading={fleet.fetching}>
                    Try again
                  </Button>
                }
              />
            ) : state === "no-results" ? (
              <EmptyState
                variant="no-results"
                title={query.trim() ? `No displays match “${query.trim()}”` : "No displays in this Space"}
                description={filtered && query.trim() ? "Check the spelling or clear the filters." : "Choose another Space or clear the filter."}
                action={
                  <Button variant="secondary" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                    Clear filters
                  </Button>
                }
              />
            ) : isOwner ? (
              <EmptyState
                icon={Tv01Icon}
                title="No displays yet"
                description="Create a display, then pair a browser to it with a link or QR code."
                action={newDisplay}
              />
            ) : (
              <EmptyState
                icon={Tv01Icon}
                title="No displays in your Spaces yet"
                description="The Owner adds displays. Ask them to create one in a Space you’re in."
              />
            )
          }
        />
      </TablePage>

      {isOwner ? (
        <NewDisplayDialog
          open={creating}
          onOpenChange={setCreating}
          spaces={fleet.spaces}
          filteredSpaceId={spaceFilter}
          onCreated={display => {
            setCreating(false)
            setPairing(display)
          }}
        />
      ) : null}
      {isOwner && pairing ? (
        <PairDialog
          display={pairing}
          open={Boolean(pairing)}
          onOpenChange={open => !open && setPairing(null)}
          mode="first"
          onViewDetails={() => navigate(`/displays/${pairing.id}`)}
        />
      ) : null}
    </LiveShell>
  )
}

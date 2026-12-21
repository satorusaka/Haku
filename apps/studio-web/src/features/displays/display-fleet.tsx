import {
  ArrowDown02Icon as ArrowDownIcon,
  ArrowUp02Icon as ArrowUpIcon,
  Search01Icon as SearchIcon,
  Tv02Icon as DisplayIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useRef, useState } from "react"
import { Link, useLocation, useMatch, useNavigate, useSearchParams } from "react-router"
import type { Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useFleet } from "@/api/queries"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { lastSeenLabel } from "@/lib/display-profile"
import { LiveShell } from "@/features/live-shell"
import { useIsOwner } from "@/session/session"
import { StatusBadge } from "@/shell/status-badge"
import { allSpaces, DisplaysToolbar, NewDisplayButton } from "@/routes/displays-toolbar"
import { DisplayRowActions } from "./display-row-actions"
import { NewDisplayDialog } from "./new-display-dialog"
import { AddDisplayDialog } from "./add-display-dialog"
import { DisplayGridMock, type GridVariant } from "./display-grid-mock"

const columnLabel = "font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase"

function Published({ display }: { display: Display }) {
  return <StatusBadge tone={display.activeRevisionId ? "positive" : "neutral"}>
    {display.activeRevisionId ? "Published" : "Unpublished"}
  </StatusBadge>
}

type Overlay = { kind: "new"; space: string | null } | { kind: "add"; code: string; display?: Display }

export function DisplayFleet() {
  const fleet = useFleet()
  const isOwner = useIsOwner()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // /displays/add?code=K7Q4MX is where a screen's QR code and the tray's Review lead.
  const adding = useMatch("/displays/add")
  const [sort, setSort] = useState<"ascending" | "descending">("ascending")
  const [overlay, setOverlay] = useState<Overlay | null>(() => adding && isOwner ? { kind: "add", code: searchParams.get("code") ?? "" } : null)
  const [open, setOpen] = useState(overlay !== null)
  const createButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const location = useLocation()
  const createAfter = useRef(false)
  useEffect(() => {
    // Review from the tray while Displays is already open.
    if (!adding || !isOwner) return
    setOverlay({ kind: "add", code: searchParams.get("code") ?? "" })
    setOpen(true)
  }, [location.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const space = fleet.spaces.some(item => item.id === searchParams.get("space"))
    ? searchParams.get("space")! : allSpaces
  const search = searchParams.get("q") ?? ""
  const spaceNames = new Map(fleet.spaces.map(item => [item.id, item.name]))
  const options = [{ value: allSpaces, label: allSpaces }, ...fleet.spaces.map(item => ({ value: item.id, label: item.name }))]
  const rows = fleet.displays.filter(display =>
    (space === allSpaces || display.spaceId === space) && display.name.toLowerCase().includes(search.trim().toLowerCase()),
  ).sort((first, second) => sort === "ascending" ? first.name.localeCompare(second.name) : second.name.localeCompare(first.name))

  function filter(key: "space" | "q", value: string) {
    const next = new URLSearchParams(searchParams)
    if (value && value !== allSpaces) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const defaultSpace = space === allSpaces ? (fleet.spaces.length === 1 ? fleet.spaces[0]!.id : null) : space

  function openCreate() {
    if (!isOwner || !fleet.spaces.length) return
    returnFocus.current = createButton.current
    setOverlay({ kind: "add", code: "" })
    setOpen(true)
  }

  function openPair(display: Display, trigger: HTMLButtonElement | null) {
    returnFocus.current = trigger
    setOverlay({ kind: "add", code: "", display })
    setOpen(true)
  }

  function dismissed() {
    if (overlay?.kind === "add" && createAfter.current) {
      createAfter.current = false
      setOverlay({ kind: "new", space: defaultSpace })
      setOpen(true)
      return
    }
    setOverlay(null)
    if (adding) navigate("/displays", { replace: true })
  }

  function focusTrigger() {
    return returnFocus.current?.getClientRects().length ? returnFocus.current : createButton.current
  }

  const firstRun = !fleet.pending && !fleet.error && fleet.displays.length === 0

  return (
    <LiveShell title="Displays">
      <PageHeader title="Displays" description={<p>
        Screens you pair with Haku. Each display belongs to one Space.{" "}
        <a className="hidden text-haku-primary underline underline-offset-2 lg:inline"
          href="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md">Learn more</a>
      </p>}>
        {!firstRun && <DisplaysToolbar space={space} setSpace={value => filter("space", value)}
          search={search} setSearch={value => filter("q", value)} options={options} isOwner={isOwner}
          create={createButton} openCreate={openCreate} createDisabled={!fleet.spaces.length}
          onRefresh={fleet.refetch} refreshing={fleet.fetching} />}
      </PageHeader>
      {fleet.pending ? (
        <p className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10" role="status"><Spinner />Loading displays…</p>
      ) : fleet.error ? (
        <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="Couldn’t load displays"
          description={problemMessage(fleet.error)}
          action={<Button variant="outline" onClick={() => void fleet.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
      ) : firstRun ? (
        <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="No displays yet"
          description={isOwner ? "Open the kiosk address on a screen, then add it here with the code it shows." : "Displays shared with your Spaces will appear here."}
          action={isOwner && <NewDisplayButton buttonRef={createButton} disabled={!fleet.spaces.length} onClick={openCreate} />} />
      ) : !rows.length ? (
        <EmptyState icon={<StudioIcon icon={SearchIcon} />} title="No displays match your filters"
          description="Check the spelling or clear the filters."
          action={<Button variant="outline" onClick={() => setSearchParams({}, { replace: true })}>Clear filters</Button>} />
      ) : searchParams.get("grid") ? (
        <DisplayGridMock variant={searchParams.get("grid") as GridVariant} displays={rows} spaceNames={spaceNames}
          isOwner={isOwner} onPair={openPair} onAdd={openCreate} />
      ) : (
        <>
          <Table aria-label="Displays" render={<div className="hidden md:block" />}
            className="table-fixed border-separate border-spacing-0 border-t border-haku-divider-subtle text-left">
            <colgroup><col className="w-[41%]" /><col /><col className="w-32" /><col /><col className="w-20" /></colgroup>
            <TableHeader className="bg-haku-raised [&_th]:border-b [&_th]:border-haku-divider-subtle">
              <TableRow className="h-14">
                <TableHead scope="col" aria-sort={sort} className="ps-6 lg:ps-10">
                  <Button variant="ghost" size="sm" className={`-ms-2.5 ${columnLabel}`}
                    onClick={() => setSort(value => value === "ascending" ? "descending" : "ascending")}>
                    Name {sort === "ascending" ? <StudioIcon icon={ArrowUpIcon} aria-hidden /> : <StudioIcon icon={ArrowDownIcon} aria-hidden />}
                  </Button>
                </TableHead>
                <TableHead scope="col" className={columnLabel}>Space</TableHead>
                <TableHead scope="col" className={columnLabel}>Published</TableHead>
                <TableHead scope="col" className={columnLabel}>Last seen</TableHead>
                <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="[&_td]:border-b [&_td]:border-haku-divider-subtle">
              {rows.map(display => <TableRow key={display.id} className="h-14">
                <TableCell className="ps-6 lg:ps-10"><Link to={`/displays/${display.id}`} className="block truncate hover:underline">{display.name}</Link></TableCell>
                <TableCell className="truncate text-haku-secondary">{spaceNames.get(display.spaceId)}</TableCell>
                <TableCell><Published display={display} /></TableCell>
                <TableCell className="truncate text-haku-secondary">{lastSeenLabel(display.lastSeenAt)}</TableCell>
                  <TableCell className="pe-6 text-end lg:pe-10"><DisplayRowActions display={display} isOwner={isOwner} onPair={openPair} /></TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
          <ul aria-label="Displays" className="px-4 md:hidden">
            {rows.map(display => <li key={display.id} className="flex min-h-16 items-center gap-3 border-b border-haku-divider-subtle">
              <div className="min-w-0 flex-1">
                <Link to={`/displays/${display.id}`} className="block truncate leading-5 hover:underline">{display.name}</Link>
                <div className="truncate text-xs text-haku-secondary">{spaceNames.get(display.spaceId)} · {lastSeenLabel(display.lastSeenAt)}</div>
              </div>
              <Published display={display} />
              <DisplayRowActions display={display} isOwner={isOwner} onPair={openPair} />
            </li>)}
          </ul>
        </>
      )}
      {overlay?.kind === "new" && <NewDisplayDialog spaces={fleet.spaces} defaultSpace={overlay.space}
        open={open} onOpenChange={setOpen} onDismissed={dismissed} finalFocus={focusTrigger}
        onCreated={display => { setOpen(false); navigate(`/displays/${display.id}`) }} />}
      {overlay?.kind === "add" && !fleet.pending && <AddDisplayDialog key={overlay.display?.id ?? overlay.code} initialCode={overlay.code} display={overlay.display}
        spaces={fleet.spaces} displays={fleet.displays} defaultSpace={defaultSpace}
        open={open} onOpenChange={setOpen} onDismissed={dismissed} finalFocus={focusTrigger}
        onCreateWithoutScreen={() => { createAfter.current = true; setOpen(false) }} />}
    </LiveShell>
  )
}

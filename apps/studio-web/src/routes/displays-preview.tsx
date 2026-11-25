import { ArrowDown, ArrowUp, EllipsisVertical, Search, TvMinimal } from "lucide-react"
import { useRef, useState } from "react"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { Button } from "@/components/ui/button"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { newFixtureDisplay, type DisplayFixture } from "./displays-fixture-data"
import { DisplaysOverlay, PairingStatus, type DisplayOverlay } from "./displays-overlay"
import { allSpaces, DisplaysToolbar, NewDisplayButton } from "./displays-toolbar"

const labelStyle = "font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase"
type OpenOverlay = (overlay: DisplayOverlay, trigger: HTMLElement | null) => void

function DisplayActions({ display, isOwner, openOverlay }: {
  display: DisplayFixture
  isOwner: boolean
  openOverlay: OpenOverlay
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <Menu>
      <MenuTrigger render={<Button ref={trigger} variant="ghost" size="icon" aria-label={`Actions for ${display.name}`} />}>
        <EllipsisVertical strokeWidth={1.5} aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem onClick={() => openOverlay({ kind: "details", display }, trigger.current)}>View display details</MenuItem>
        {isOwner && (
          <MenuItem onClick={() => openOverlay({ kind: "pair", display }, trigger.current)}>
            {display.paired ? "Pair replacement" : "Pair display"}
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  )
}

function DisplayName({ display, compact = false }: { display: DisplayFixture; compact?: boolean }) {
  const meta = compact
    ? [display.space, display.profile?.size, display.published].filter(Boolean).join(" · ")
    : display.profile ? `${display.profile.size} · ${display.profile.orientation}` : "Profile pending"
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className={cn("size-1.5 shrink-0 rounded-full", display.online ? "bg-haku-positive" : "bg-haku-tertiary")} aria-hidden />
      <div className="min-w-0">
        <div className="truncate leading-5">{display.name}</div>
        <div className="truncate text-xs leading-4 text-haku-secondary">{meta}</div>
      </div>
    </div>
  )
}

export function DisplaysPreview({ isOwner, displays, onDisplayCreated }: {
  isOwner: boolean
  displays: DisplayFixture[]
  onDisplayCreated: (display: DisplayFixture) => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const [space, setSpace] = useState(allSpaces)
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<"ascending" | "descending" | "none">("none")
  const [overlay, setOverlay] = useState<DisplayOverlay | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const create = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  function openOverlay(next: DisplayOverlay, trigger: HTMLElement | null) {
    returnFocus.current = trigger
    setOverlay(next)
    setOverlayOpen(true)
  }

  function openCreate() {
    openOverlay({ kind: "new" }, create.current)
  }

  function createDisplay(name: string) {
    const sequence = displays.filter(display => !display.paired).length
    const display = newFixtureDisplay(name, space === allSpaces ? "Home" : space, sequence)
    onDisplayCreated(display)
    setSearch("")
    setOverlay({ kind: "pair", display })
  }

  const query = search.trim()
  const rows = displays.filter(display =>
    (space === allSpaces || display.space === space) && display.name.toLowerCase().includes(query.toLowerCase()),
  )
  if (sort !== "none") {
    rows.sort((first, second) => sort === "ascending"
      ? first.name.localeCompare(second.name)
      : second.name.localeCompare(first.name))
  }

  return (
    <>
      <PageHeader title="Displays" description={
        <p>
          Screens you pair with Haku. Each display belongs to one Space.{" "}
          <a className="hidden text-haku-primary underline lg:inline underline-offset-2" href="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md">Learn more</a>
        </p>
      }>
        {displays.length > 0 && <DisplaysToolbar space={space} setSpace={setSpace} search={search} setSearch={setSearch}
          isOwner={isOwner} create={create} openCreate={openCreate} />}
      </PageHeader>
      {displays.length === 0 ? (
        <EmptyState icon={<TvMinimal strokeWidth={1.5} />} title="No displays yet"
          description="Create a display, then pair a browser to it with a link or QR code."
          action={isOwner && <NewDisplayButton buttonRef={create} disabled={false} onClick={openCreate} />} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Search strokeWidth={1.5} />} title={query ? `No displays match “${query}”` : "No displays in this Space"}
          description="Check the spelling or clear the filters."
          action={<Button variant="outline" onClick={() => { setSearch(""); setSpace(allSpaces) }}>Clear filters</Button>} />
      ) : (
        <>
          <Table aria-label="Displays" render={<div className="hidden md:block" />} className="table-fixed border-separate border-spacing-0 border-t border-haku-divider-subtle text-left">
            <colgroup>
              <col className="w-[46.5%] lg:w-[41%]" />
              <col className="w-[19.5%] lg:w-auto" />
              <col className="hidden lg:table-column" />
              <col className="hidden lg:table-column" />
              <col className="lg:w-28" />
              <col className="w-24 lg:w-20" />
            </colgroup>
            <TableHeader className="bg-haku-raised [&_th]:border-b [&_th]:border-haku-divider-subtle">
              <TableRow className="h-14">
                <TableHead scope="col" aria-sort={sort} className="ps-10">
                  <Button variant="ghost" size="sm" className={cn(labelStyle, "-ms-2.5")} onClick={() => setSort(value => value === "ascending" ? "descending" : "ascending")}>
                    Name {sort === "ascending" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                  </Button>
                </TableHead>
                <TableHead scope="col" className={labelStyle}>Space</TableHead>
                <TableHead scope="col" className={cn(labelStyle, "hidden lg:table-cell")}>Pages</TableHead>
                <TableHead scope="col" className={cn(labelStyle, "hidden lg:table-cell")}>Published</TableHead>
                <TableHead scope="col" className={labelStyle}>Pairing</TableHead>
                <TableHead scope="col"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="[&_td]:border-b [&_td]:border-haku-divider-subtle">
              {rows.map(display => (
                <TableRow key={display.id} className="h-14">
                  <TableCell className="ps-10"><DisplayName display={display} /></TableCell>
                  <TableCell className="truncate text-haku-secondary">{display.space}</TableCell>
                  <TableCell className="hidden text-haku-secondary lg:table-cell">{display.pages} {display.pages === 1 ? "page" : "pages"}</TableCell>
                  <TableCell className="hidden font-mono text-haku-secondary lg:table-cell">{display.published ?? "—"}</TableCell>
                  <TableCell><PairingStatus display={display} /></TableCell>
                  <TableCell className="pe-10 text-end"><DisplayActions display={display} isOwner={isOwner} openOverlay={openOverlay} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ul aria-label="Displays" className="px-4 md:hidden">
            {rows.map(display => (
              <li key={display.id} className="flex min-h-16 items-center gap-3 border-b border-haku-divider-subtle">
                <div className="min-w-0 flex-1"><DisplayName display={display} compact /></div>
                <PairingStatus display={display} />
                <DisplayActions display={display} isOwner={isOwner} openOverlay={openOverlay} />
              </li>
            ))}
          </ul>
        </>
      )}
      {overlay && <DisplaysOverlay
        overlay={overlay}
        phone={phone}
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        onDismissed={() => setOverlay(null)}
        finalFocus={() => returnFocus.current?.getClientRects().length ? returnFocus.current : create.current}
        onCreate={createDisplay}
      />}
    </>
  )
}

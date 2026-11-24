import { ArrowDown, ArrowUp, ChevronDown, EllipsisVertical, Filter, Plus, RotateCw, Search } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shell/status-badge"

const spaces = ["All Spaces", "Home", "Kitchen", "Studio flat"]
const displays = [
  { name: "Bedroom", space: "Home", published: true, lastSeen: "1 day ago" },
  { name: "Hallway clock", space: "Home", published: true, lastSeen: "3 h ago" },
  { name: "Kitchen panel", space: "Kitchen", published: true, lastSeen: "Just now" },
  { name: "Office portrait", space: "Studio flat", published: false, lastSeen: "Never" },
]

type Display = (typeof displays)[number]

const outlineControl = "h-8 rounded-[var(--haku-control-radius)] border-haku-control bg-haku-raised text-haku-primary shadow-none before:shadow-none hover:border-haku-control-hover dark:bg-haku-raised dark:before:shadow-none"
const iconControl = cn(outlineControl, "size-8 max-md:size-10")
const labelStyle = "font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase"

function DisplayStatus({ display }: { display: Display }) {
  return <StatusBadge tone={display.published ? "positive" : "neutral"}>{display.published ? "Published" : "Not published"}</StatusBadge>
}

function DisplayActions({ display, onDetails }: { display: Display; onDetails: (display: Display) => void }) {
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost" size="icon" className="size-8 rounded-[var(--haku-control-radius)] text-haku-secondary" aria-label={`Actions for ${display.name}`} />}>
        <EllipsisVertical strokeWidth={1.5} />
      </MenuTrigger>
      <MenuPopup align="end" className="studio-shell-type">
        <MenuItem onClick={() => onDetails(display)}>View display details</MenuItem>
      </MenuPopup>
    </Menu>
  )
}

export function DisplaysPreview({ isOwner }: { isOwner: boolean }) {
  const [space, setSpace] = useState(spaces[0]!)
  const [search, setSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [ascending, setAscending] = useState(true)
  const [notice, setNotice] = useState("")
  const [preview, setPreview] = useState<Display | "new" | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)

  function openPreview(next: Display | "new") {
    setPreview(next)
    setPreviewOpen(true)
  }

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setSearchOpen(true)
        searchInput.current?.focus()
      }
    }
    window.addEventListener("keydown", focusSearch)
    return () => window.removeEventListener("keydown", focusSearch)
  }, [])

  const rows = displays.filter(display =>
    (space === spaces[0] || display.space === space) && display.name.toLowerCase().includes(search.trim().toLowerCase())
  )
  if (!ascending) rows.reverse()

  return (
    <>
      <div className="px-4 pt-2 pb-3 md:px-6 md:pt-7 md:pb-6 lg:px-10">
        <h1 className="text-2xl leading-8 font-normal">Displays</h1>
        <p className="mt-2 text-sm leading-5 text-haku-secondary">
          Screens you pair with Haku. Each display belongs to one Space.{" "}
          <a className="text-haku-primary underline underline-offset-2" href="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md">Learn more</a>
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-6" aria-label="Display controls">
          <div className="hidden w-[200px] md:block">
            <Select items={spaces.map(value => ({ value, label: value }))} value={space} onValueChange={value => value !== null && setSpace(value)}>
              <SelectTrigger aria-label="Filter by Space" indicator={<ChevronDown strokeWidth={1.5} />} className={cn(outlineControl, "min-h-8 gap-1 px-2.5 text-[13px]")}>
                <span className="text-haku-secondary">Space:</span>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup alignItemWithTrigger={false} className="studio-shell-type">
                {spaces.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
              </SelectPopup>
            </Select>
          </div>
          <Button variant="outline" size="icon" aria-label="Search displays" aria-expanded={searchOpen} className={cn(iconControl, "md:hidden")} onClick={() => setSearchOpen(open => !open)}>
            <Search strokeWidth={1.5} />
          </Button>
          <div className="md:hidden">
            <Menu>
              <MenuTrigger render={<Button variant="outline" size="icon" className={iconControl} aria-label="Filter by Space" />}>
                <Filter strokeWidth={1.5} />
              </MenuTrigger>
              <MenuPopup align="start" className="studio-shell-type">
                <MenuRadioGroup value={space} onValueChange={setSpace}>
                  {spaces.map(value => <MenuRadioItem key={value} value={value} closeOnClick>{value}</MenuRadioItem>)}
                </MenuRadioGroup>
              </MenuPopup>
            </Menu>
          </div>
          <div className={cn("relative order-last w-full md:order-none md:block md:w-80", !searchOpen && "hidden")}>
            <Input ref={searchInput} type="search" aria-label="Search displays" placeholder="Search displays" aria-keyshortcuts="Meta+K Control+K"
              value={search} onChange={event => setSearch(event.target.value)}
              className="h-8 rounded-[var(--haku-control-radius)] border-haku-control bg-haku-field py-0 pr-9 pl-6 shadow-none before:shadow-none hover:border-haku-control-hover dark:bg-haku-field dark:before:shadow-none [&_input]:h-full [&_input]:text-sm [&_input]:placeholder:text-haku-tertiary" />
            <Search className="pointer-events-none absolute start-2.5 top-2 size-4 text-haku-tertiary" strokeWidth={1.5} aria-hidden />
            <kbd className="pointer-events-none absolute end-2 top-1.5 hidden rounded-sm bg-haku-raised px-1 font-mono text-[11px] leading-5 text-haku-secondary md:block">⌘K</kbd>
          </div>
          <Button variant="outline" size="icon" aria-label="Refresh displays" className={iconControl} onClick={() => setNotice("Display preview refreshed.")}>
            <RotateCw strokeWidth={1.5} />
          </Button>
          <Button variant="jade" className="ml-auto h-8 rounded-[var(--haku-control-radius)] px-3 text-[13px] max-md:h-10" disabled={!isOwner} onClick={() => openPreview("new")}>
            <Plus strokeWidth={1.5} />New display
          </Button>
          <span className="sr-only" role="status">{notice}</span>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-haku-divider px-4 py-6 text-haku-secondary md:px-6 lg:px-10">No displays match your filters.</p>
      ) : (
        <>
          <table aria-label="Displays" className="hidden w-full table-fixed border-collapse text-left text-sm md:table">
            <colgroup><col className="w-[41.333%]" /><col /><col /><col /><col className="w-14" /></colgroup>
            <thead className="border-y border-haku-divider bg-haku-raised">
              <tr className="h-14">
                <th scope="col" aria-sort={ascending ? "ascending" : "descending"} className="pl-6 lg:pl-10">
                  <Button variant="ghost" size="sm" className={cn(labelStyle, "-ml-2 rounded-sm px-2")} onClick={() => setAscending(value => !value)}>
                    Name {ascending ? <ArrowUp /> : <ArrowDown />}
                  </Button>
                </th>
                <th scope="col" className={labelStyle}>Space</th>
                <th scope="col" className={labelStyle}>Published</th>
                <th scope="col" className={labelStyle}>Last seen</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(display => (
                <tr key={display.name} className="h-14 border-b border-haku-divider last:border-b-0">
                  <td className="pl-6 lg:pl-10">{display.name}</td>
                  <td>{display.space}</td>
                  <td><DisplayStatus display={display} /></td>
                  <td className="text-haku-secondary">{display.lastSeen}</td>
                  <td className="pr-4 text-end"><DisplayActions display={display} onDetails={openPreview} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul aria-label="Displays" className="px-4 md:hidden">
            {rows.map(display => (
              <li key={display.name} className="flex min-h-16 items-center gap-3 border-b border-haku-divider">
                <div className="min-w-0 flex-1">
                  <div className="truncate">{display.name}</div>
                  <div className="truncate text-[13px] text-haku-secondary">{display.space} · {display.lastSeen}</div>
                </div>
                <DisplayStatus display={display} />
                <DisplayActions display={display} onDetails={openPreview} />
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen} onOpenChangeComplete={open => {
        if (!open) setPreview(null)
      }}>
        <DialogPopup className="studio-shell-type sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{preview === "new" ? "New display" : preview?.name}</DialogTitle>
            <DialogDescription>
              {preview === "new" ? "Display creation is available in the reference Studio." : `${preview?.space ?? ""} · ${preview?.lastSeen ?? ""}`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter><DialogClose render={<Button variant="outline" />}>Close</DialogClose></DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  )
}

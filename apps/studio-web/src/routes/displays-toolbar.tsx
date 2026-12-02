import {
  FunnelSimpleIcon,
  PlusIcon,
  ArrowsClockwiseIcon as RefreshIcon,
  MagnifyingGlassIcon as SearchIcon,
} from "@phosphor-icons/react"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useId, useRef, useState, type RefObject } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

export const allSpaces = "All Spaces"

export function NewDisplayButton({ buttonRef, disabled, onClick, className, describedBy }: {
  buttonRef: RefObject<HTMLButtonElement | null>
  disabled: boolean
  onClick: () => void
  className?: string
  describedBy?: string
}) {
  return (
    <Button ref={buttonRef} variant="jade" className={className} disabled={disabled} onClick={onClick} aria-describedby={describedBy}>
      <StudioIcon icon={PlusIcon} aria-hidden />New display
    </Button>
  )
}

export function DisplaysToolbar({ space, setSpace, search, setSearch, isOwner, create, openCreate, options, onRefresh, refreshing, createDisabled }: {
  space: string
  setSpace: (space: string) => void
  search: string
  setSearch: (search: string) => void
  isOwner: boolean
  create: RefObject<HTMLButtonElement | null>
  openCreate: () => void
  options: { value: string; label: string }[]
  onRefresh?: () => Promise<void>
  refreshing?: boolean
  createDisabled?: boolean
}) {
  const [searchOpen, setSearchOpen] = useState(Boolean(search))
  const [notice, setNotice] = useState("")
  const createDescription = useId()
  const searchInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && !document.querySelector("[role=dialog][data-open]")) {
        event.preventDefault()
        setSearchOpen(true)
        searchInput.current?.focus()
      }
    }
    window.addEventListener("keydown", focusSearch)
    return () => window.removeEventListener("keydown", focusSearch)
  }, [])

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 font-sans [font-feature-settings:normal] sm:mt-7 sm:max-w-[358px] lg:mt-6 lg:max-w-none" aria-label="Display controls">
      <div className="hidden w-[200px] lg:block">
        <Select items={options} value={space} onValueChange={value => value !== null && setSpace(value)}>
          <SelectTrigger aria-label="Filter by Space">
            <span className="text-muted-foreground">Space:</span>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            {options.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectPopup>
        </Select>
      </div>
      <Button variant="outline" size="icon" aria-label="Search displays" aria-expanded={searchOpen} className="lg:hidden" onClick={() => setSearchOpen(open => !open)}>
        <StudioIcon icon={SearchIcon} aria-hidden />
      </Button>
      <div className="lg:hidden">
        <Menu>
          <MenuTrigger render={<Button variant="outline" size="icon" aria-label="Filter by Space" />}>
            <StudioIcon icon={FunnelSimpleIcon} aria-hidden />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuRadioGroup value={space} onValueChange={setSpace}>
              {options.map(({ value, label }) => <MenuRadioItem key={value} value={value} closeOnClick>{label}</MenuRadioItem>)}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
      </div>
      <div className={cn("relative order-last w-full lg:order-none lg:block lg:w-80", !searchOpen && "hidden")}>
        <Input ref={searchInput} type="search" aria-label="Search displays" placeholder="Search displays" aria-keyshortcuts="Meta+K Control+K"
          value={search} onChange={event => setSearch(event.target.value)}
          className="[&_input]:ps-8 lg:[&_input]:pe-10" />
        <StudioIcon icon={SearchIcon} className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <kbd className="pointer-events-none absolute end-2 top-1/2 hidden -translate-y-1/2 rounded-sm bg-muted px-1 font-mono text-xs text-muted-foreground lg:block">⌘K</kbd>
      </div>
      <Button variant="outline" size="icon" aria-label="Refresh displays" loading={refreshing} onClick={() => {
        if (onRefresh) void onRefresh()
        else setNotice("Display preview refreshed.")
      }}>
        <StudioIcon icon={RefreshIcon} aria-hidden />
      </Button>
      <NewDisplayButton buttonRef={create} disabled={!isOwner || Boolean(createDisabled)} onClick={openCreate} className="ms-auto"
        describedBy={isOwner ? undefined : createDescription} />
      {!isOwner && <p id={createDescription} className="order-last w-full text-end text-xs text-haku-secondary">
        Only the Owner can create displays.
      </p>}
      <span className="sr-only" role="status">{notice}</span>
    </div>
  )
}

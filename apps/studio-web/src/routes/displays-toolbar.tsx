import { Filter, Plus, RotateCw, Search } from "lucide-react"
import { useEffect, useRef, useState, type RefObject } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { displaySpaces } from "./displays-fixture-data"

export const allSpaces = "All Spaces"
const spaces = [allSpaces, ...displaySpaces]

export function NewDisplayButton({ buttonRef, disabled, onClick, className }: {
  buttonRef: RefObject<HTMLButtonElement | null>
  disabled: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <Button ref={buttonRef} variant="jade" className={className} disabled={disabled} onClick={onClick}>
      <Plus aria-hidden />New display
    </Button>
  )
}

export function DisplaysToolbar({ space, setSpace, search, setSearch, isOwner, create, openCreate }: {
  space: string
  setSpace: (space: string) => void
  search: string
  setSearch: (search: string) => void
  isOwner: boolean
  create: RefObject<HTMLButtonElement | null>
  openCreate: () => void
}) {
  const [searchOpen, setSearchOpen] = useState(Boolean(search))
  const [notice, setNotice] = useState("")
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
        <Select items={spaces.map(value => ({ value, label: value }))} value={space} onValueChange={value => value !== null && setSpace(value)}>
          <SelectTrigger aria-label="Filter by Space">
            <span className="text-muted-foreground">Space:</span>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            {spaces.map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
          </SelectPopup>
        </Select>
      </div>
      <Button variant="outline" size="icon" aria-label="Search displays" aria-expanded={searchOpen} className="lg:hidden" onClick={() => setSearchOpen(open => !open)}>
        <Search aria-hidden />
      </Button>
      <div className="lg:hidden">
        <Menu>
          <MenuTrigger render={<Button variant="outline" size="icon" aria-label="Filter by Space" />}>
            <Filter aria-hidden />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuRadioGroup value={space} onValueChange={setSpace}>
              {spaces.map(value => <MenuRadioItem key={value} value={value} closeOnClick>{value}</MenuRadioItem>)}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
      </div>
      <div className={cn("relative order-last w-full lg:order-none lg:block lg:w-80", !searchOpen && "hidden")}>
        <Input ref={searchInput} type="search" aria-label="Search displays" placeholder="Search displays" aria-keyshortcuts="Meta+K Control+K"
          value={search} onChange={event => setSearch(event.target.value)}
          className="[&_input]:ps-8 lg:[&_input]:pe-10" />
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <kbd className="pointer-events-none absolute end-2 top-1/2 hidden -translate-y-1/2 rounded-sm bg-muted px-1 font-mono text-xs text-muted-foreground lg:block">⌘K</kbd>
      </div>
      <Button variant="outline" size="icon" aria-label="Refresh displays" onClick={() => setNotice("Display preview refreshed.")}>
        <RotateCw aria-hidden />
      </Button>
      <NewDisplayButton buttonRef={create} disabled={!isOwner} onClick={openCreate} className="ms-auto" />
      <span className="sr-only" role="status">{notice}</span>
    </div>
  )
}

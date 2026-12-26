// The widget icon picker over every Material Symbol (HAK-299, direction A picked by Jimmy on 16 December 2026): a grid
// popover with search, Material's categories as chips, Recent and Suggested first, and the highlighted icon named in the
// footer. Google's own site is one click away for browsing at full size; a name copied from there finds itself here.
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useEffect, useId, useMemo, useRef, useState } from "react"
import { HakuIcon } from "@haku/renderer-react"
import { isIconName } from "@haku/contracts"
import { ArrowUpRight01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxInput, ComboboxPopup, ComboboxPrimitive, ComboboxTrigger } from "@/components/ui/combobox"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { categoryRank, loadIconCatalog, readRecentIcons, rememberRecentIcon, searchIcons, useIconCatalog } from "./icon-catalog"

/** Google's Material Symbols browser, Rounded style, for looking through icons at full size. */
export const materialSymbolsSite = "https://fonts.google.com/icons?icon.set=Material+Symbols&icon.style=Rounded"

const columns = 8
/** A search shows at most this many: past it, more words narrow it faster than scrolling would. */
const shownResults = 240
const suggestedChip = "Suggested"
/** Material's categories a home display reaches for most come first; the rest follow alphabetically. */

type Group = { value: string; label: string; count?: number; items: string[] }

export function iconLabel(name: string) {
  const words = name.replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const known = (name: string | null | undefined): name is string => typeof name === "string" && isIconName(name)

/**
 * Every Material Symbol, searchable by name, each shown as it draws. With `onClear`, a picked icon can go back to
 * `fallback`, which the empty picker shows dimmed.
 */
export function IconPicker({ labelId, value, onChange, fallback, onClear, clearLabel, variant = "field" }: {
  labelId: string; value: string | null; onChange: (name: string) => void
  fallback?: string; onClear?: () => void; clearLabel?: string
  /** `compact` is a borderless button that shows only the icon, for rows in a card. */
  variant?: "field" | "compact"
}) {
  const catalog = useIconCatalog()
  useEffect(() => { void loadIconCatalog() }, [])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [chip, setChip] = useState(suggestedChip)
  const [recent, setRecent] = useState<string[]>([])
  const [highlighted, setHighlighted] = useState<string | undefined>()
  const trigger = useRef<HTMLButtonElement>(null)
  const searchLabelId = useId()
  const selected = known(value) ? value : null
  const shown = known(fallback) ? fallback : null
  const description = selected ? `Icon: ${iconLabel(selected)}` : shown ? `Default icon: ${iconLabel(shown)}` : "No icon"

  const searching = query.trim() !== ""
  const matches = useMemo(() => searching ? searchIcons(catalog.names, query) : [], [catalog.names, query, searching])
  const groups = useMemo<Group[]>(() => {
    if (searching) return matches.length ? [{ value: "results", label: "Best matches first", items: matches.slice(0, shownResults) }] : []
    if (chip !== suggestedChip && catalog.categories[chip]) {
      const items = [...catalog.categories[chip]!]
      return [{ value: chip, label: chip, count: items.length, items }]
    }
    const recentIcons = recent.filter(known)
    return [
      ...recentIcons.length ? [{ value: "recent", label: "Recent", items: recentIcons }] : [],
      // Each icon shows once: a recent pick leaves the suggestions.
      { value: "suggested", label: "Suggested for Haku", count: catalog.suggested.length, items: catalog.suggested.filter(name => !recentIcons.includes(name)) },
    ]
  }, [searching, matches, chip, catalog.categories, catalog.suggested, recent])

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (next) { setRecent(readRecentIcons()); setQuery(""); setChip(suggestedChip); setHighlighted(undefined) }
  }
  function pick(name: string) {
    rememberRecentIcon(name)
    onChange(name)
  }
  const footerIcon = highlighted ?? selected ?? shown
  const total = catalog.loaded ? catalog.names.length.toLocaleString("en") : null

  return <Combobox<string | null> grid items={groups} filteredItems={groups} filter={null} value={selected}
    open={open} onOpenChange={onOpenChange} inputValue={query} onInputValueChange={setQuery}
    itemToStringLabel={name => name ? iconLabel(name) : ""} onItemHighlighted={name => setHighlighted(name ?? undefined)}
    onValueChange={name => { if (name) pick(name) }}>
    <ComboboxTrigger ref={trigger} aria-labelledby={labelId} aria-description={description}
      render={variant === "compact"
        ? <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 px-1.5 text-haku-secondary" />
        : <Button variant="outline" className="w-full justify-start gap-2 px-2.5 font-normal" />}>
      {selected ? <HakuIcon name={selected} className="size-4 text-foreground" />
        : shown ? <HakuIcon name={shown} className="size-4 opacity-64" />
        : <span aria-hidden className="size-4 rounded-sm border border-dashed border-haku-tertiary" />}
      {variant === "field"
        ? <span className={cn("min-w-0 flex-1 truncate text-start", !selected && "text-haku-secondary")}>{selected ? iconLabel(selected) : shown ? "Default" : "No icon"}</span>
        : !selected && shown && <span className="font-mono text-xs">Default</span>}
      <StudioIcon icon={UnfoldMoreIcon} className="size-4 opacity-80" aria-hidden />
    </ComboboxTrigger>
    <ComboboxPopup anchor={trigger} align={variant === "compact" ? "end" : "start"} className="w-88 max-w-(--available-width)">
      <div className="grid gap-2 border-b p-2">
        {/* The root's label names the trigger; the search names itself. */}
        <span id={searchLabelId} hidden>Search icons</span>
        <ComboboxInput showTrigger={false} size="sm" aria-labelledby={searchLabelId}
          placeholder={total ? `Search ${total} icons` : "Search icons"} />
        {searching
          ? <p role="status" className="px-1 text-xs text-muted-foreground">{matches.length ? resultsLabel(matches.length) : "No icons match."}</p>
          : <CategoryChips categories={Object.keys(catalog.categories)} chip={chip} onChip={setChip} />}
      </div>
      <ScrollArea overscrollContain scrollbarGutter scrollFade className="h-[min(20rem,calc(var(--available-height)-10rem))] min-h-32">
        <ComboboxPrimitive.List className="px-1.5 pb-1.5">
          {(group: Group) => <ComboboxPrimitive.Group key={group.value} items={group.items} className="pt-1">
            <ComboboxPrimitive.GroupLabel className="px-1.5 pt-2 pb-1 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
              {group.label}{group.count !== undefined && <span className="tracking-normal normal-case opacity-72"> · {group.count}</span>}
            </ComboboxPrimitive.GroupLabel>
            {rows(group.items).map((row, index) => <ComboboxPrimitive.Row key={index} className="grid grid-cols-8 gap-0.5">
              {row.map(name => <ComboboxPrimitive.Item key={name} value={name} aria-label={iconLabel(name)}
                className="flex aspect-square cursor-default items-center justify-center rounded-md text-foreground outline-none data-highlighted:bg-accent data-selected:bg-primary data-selected:text-primary-foreground">
                <HakuIcon name={name} weight={name === selected ? "fill" : "regular"} className="size-5" />
              </ComboboxPrimitive.Item>)}
            </ComboboxPrimitive.Row>)}
          </ComboboxPrimitive.Group>}
        </ComboboxPrimitive.List>
        {searching && !matches.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          Try another word, or browse <a className="text-haku-primary underline underline-offset-2" href={materialSymbolsSite} target="_blank"
            rel="noreferrer">Material Symbols</a> and paste a name here.
        </p>}
      </ScrollArea>
      {/* One height whether or not there is an icon to name, so the footer never jumps. */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-t px-3">
        {footerIcon
          ? <HakuIcon name={footerIcon} className={cn("size-7 shrink-0", !highlighted && !selected && "opacity-64")} />
          : <span aria-hidden className="size-7 shrink-0 rounded-md border border-dashed border-haku-tertiary" />}
        <span className="grid min-w-0 flex-1">
          <span className={cn("truncate text-sm", !footerIcon && "text-muted-foreground")}>
            {footerIcon ? iconLabel(footerIcon) : "No icon"}
            {footerIcon && !highlighted && !selected && <span className="text-muted-foreground"> · Default</span>}
          </span>
          {footerIcon && <code className="truncate font-mono text-xs text-muted-foreground">{footerIcon}</code>}
        </span>
        <Button variant="ghost" size="sm" className="shrink-0 gap-1 text-haku-secondary"
          render={<a href={materialSymbolsSite} target="_blank" rel="noreferrer" />} aria-label="Browse Material Symbols on Google Fonts">
          Browse<StudioIcon icon={ArrowUpRight01Icon} className="size-3.5" aria-hidden />
        </Button>
        {/* Going back to the default sits apart from the grid it would otherwise be mistaken for. */}
        {onClear && selected && <Button variant="outline" size="sm" className="shrink-0" aria-label={clearLabel}
          onClick={() => { onClear(); setOpen(false) }}>
          Clear
        </Button>}
      </div>
    </ComboboxPopup>
  </Combobox>
}

function resultsLabel(count: number) {
  const noun = count === 1 ? "icon" : "icons"
  return count > shownResults ? `Showing ${shownResults} of ${count.toLocaleString("en")} ${noun}. Add a word to narrow it.` : `${count} ${noun}`
}

function rows(items: readonly string[]) {
  const out: string[][] = []
  for (let index = 0; index < items.length; index += columns) out.push(items.slice(index, index + columns))
  return out
}

/** Suggested, then Material's categories; scrolls sideways when they don't fit. */
function CategoryChips({ categories, chip, onChip }: { categories: string[]; chip: string; onChip: (chip: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  // A mouse wheel only scrolls up and down: turn that into sideways scrolling here. React's wheel handler is passive,
  // so it can't stop the page from scrolling too; a native listener can.
  useEffect(() => {
    const element = row.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || element.scrollWidth <= element.clientWidth) return
      event.preventDefault()
      element.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY
    }
    element.addEventListener("wheel", onWheel, { passive: false })
    return () => element.removeEventListener("wheel", onWheel)
  }, [])
  // A coss Toggle Group with one chip pressed at a time; pressing the pressed chip again keeps it.
  return <ToggleGroup ref={row} aria-label="Icon categories" value={[chip]} onValueChange={next => { const picked = next.at(-1); if (picked && picked !== chip) onChip(picked) }}
    className="-mx-2 flex w-auto justify-start gap-1.5 overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none]">
    {[suggestedChip, ...[...categories].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))].map(name => <ToggleGroupItem key={name} value={name}
      className="h-auto min-w-0 shrink-0 rounded-full border-0 bg-accent px-2.5 py-0.5 text-xs font-normal text-muted-foreground before:hidden hover:bg-accent hover:text-foreground data-pressed:bg-foreground data-pressed:text-background sm:h-auto sm:min-w-0 sm:text-xs">
      {name}
    </ToggleGroupItem>)}
  </ToggleGroup>
}

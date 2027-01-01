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
import { useSidewaysWheel } from "@/lib/sideways-wheel"
import { cn } from "@/lib/utils"
import { searchExtensionIcons, useExtensionIcons, type ExtensionIconEntry } from "@/features/extensions/extension-assets"
import { categoryRank, loadIconCatalog, readRecentIcons, rememberRecentIcon, searchIcons, useIconCatalog } from "./icon-catalog"

/** Google's Material Symbols browser, Rounded style, for looking through icons at full size. */
export const materialSymbolsSite = "https://fonts.google.com/icons?icon.set=Material+Symbols&icon.style=Rounded"

const columns = 8
/** A search shows at most this many: past it, more words narrow it faster than scrolling would. */
const shownResults = 240
const suggestedChip = "Suggested"
/** Material's categories a home display reaches for most come first; the rest follow alphabetically. */

type Group = { value: string; label: string; count?: number; items: string[] }

/** A Material name in words, or an extension icon's own label when Studio knows it (doc 34). */
export function iconLabel(name: string, extension?: ReadonlyMap<string, ExtensionIconEntry>) {
  const own = extension?.get(name)
  if (own) return own.label
  const words = name.slice(name.indexOf(":") + 1).replace(/_/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}
/** A chip for one extension's icons. */
const extensionChip = (id: string) => "extension:" + id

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
  const extensionItems = useExtensionIcons()
  const byName = useMemo(() => new Map(extensionItems.map(item => [item.name, item])), [extensionItems])
  // One chip and one group for each extension that adds icons, by its title.
  const extensions = useMemo(() => {
    const found = new Map<string, { id: string; title: string; names: string[] }>()
    for (const item of extensionItems) {
      const entry = found.get(item.extension.id) ?? { id: item.extension.id, title: item.extension.title, names: [] }
      entry.names.push(item.name)
      found.set(item.extension.id, entry)
    }
    return [...found.values()].sort((a, b) => a.title.localeCompare(b.title))
  }, [extensionItems])
  const label = (name: string) => iconLabel(name, byName)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [chip, setChip] = useState(suggestedChip)
  const [recent, setRecent] = useState<string[]>([])
  const [highlighted, setHighlighted] = useState<string | undefined>()
  const trigger = useRef<HTMLButtonElement>(null)
  const searchLabelId = useId()
  const selected = known(value) ? value : null
  const shown = known(fallback) ? fallback : null
  const description = selected ? `Icon: ${label(selected)}` : shown ? `Default icon: ${label(shown)}` : "No icon"

  const searching = query.trim() !== ""
  // An extension's icons come first: an Owner who types "bus" most likely wants the bus extension's own.
  const matches = useMemo(() => searching ? [...searchExtensionIcons(extensionItems, query), ...searchIcons(catalog.names, query)] : [],
    [catalog.names, extensionItems, query, searching])
  const groups = useMemo<Group[]>(() => {
    if (searching) return matches.length ? [{ value: "results", label: "Best matches first", items: matches.slice(0, shownResults) }] : []
    const chosen = extensions.find(extension => extensionChip(extension.id) === chip)
    if (chosen) return [{ value: chip, label: `From ${chosen.title}`, count: chosen.names.length, items: chosen.names }]
    if (chip !== suggestedChip && catalog.categories[chip]) {
      const items = [...catalog.categories[chip]!]
      return [{ value: chip, label: chip, count: items.length, items }]
    }
    const recentIcons = recent.filter(known)
    return [
      ...recentIcons.length ? [{ value: "recent", label: "Recent", items: recentIcons }] : [],
      ...extensions.map(extension => ({ value: extensionChip(extension.id), label: `From ${extension.title}`, count: extension.names.length,
        items: extension.names.filter(name => !recentIcons.includes(name)) })).filter(group => group.items.length),
      // Each icon shows once: a recent pick leaves the suggestions.
      { value: "suggested", label: "Suggested for Haku", count: catalog.suggested.length, items: catalog.suggested.filter(name => !recentIcons.includes(name)) },
    ]
  }, [searching, matches, chip, catalog.categories, catalog.suggested, recent, extensions])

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
    itemToStringLabel={name => name ? label(name) : ""} onItemHighlighted={name => setHighlighted(name ?? undefined)}
    onValueChange={name => { if (name) pick(name) }}>
    <ComboboxTrigger ref={trigger} aria-labelledby={labelId} aria-description={description}
      render={variant === "compact"
        ? <Button variant="ghost" size="sm" className="shrink-0 gap-1.5 px-1.5 text-haku-secondary" />
        : <Button variant="outline" className="w-full justify-start gap-2 px-2.5 font-normal" />}>
      {selected ? <HakuIcon name={selected} className="size-4 text-foreground" />
        : shown ? <HakuIcon name={shown} className="size-4 opacity-64" />
        : <span aria-hidden className="size-4 rounded-sm border border-dashed border-haku-tertiary" />}
      {variant === "field"
        ? <span className={cn("min-w-0 flex-1 truncate text-start", !selected && "text-haku-secondary")}>{selected ? label(selected) : shown ? "Default" : "No icon"}</span>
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
          : <CategoryChips categories={Object.keys(catalog.categories)} extensions={extensions.map(({ id, title }) => ({ value: extensionChip(id), label: title }))}
            chip={chip} onChip={setChip} />}
      </div>
      <ScrollArea overscrollContain scrollbarGutter scrollFade className="h-[min(20rem,calc(var(--available-height)-10rem))] min-h-32">
        <ComboboxPrimitive.List className="px-1.5 pb-1.5">
          {(group: Group) => <ComboboxPrimitive.Group key={group.value} items={group.items} className="pt-1">
            <ComboboxPrimitive.GroupLabel className="px-1.5 pt-2 pb-1 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
              {group.label}{group.count !== undefined && <span className="tracking-normal normal-case opacity-72"> · {group.count}</span>}
            </ComboboxPrimitive.GroupLabel>
            {rows(group.items).map((row, index) => <ComboboxPrimitive.Row key={index} className="grid grid-cols-8 gap-0.5">
              {row.map(name => <ComboboxPrimitive.Item key={name} value={name} aria-label={label(name)}
                title={byName.has(name) ? `${label(name)} · From ${byName.get(name)!.extension.title}` : undefined}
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
            {footerIcon ? label(footerIcon) : "No icon"}
            {footerIcon && !highlighted && !selected && <span className="text-muted-foreground"> · Default</span>}
          </span>
          {footerIcon && (byName.has(footerIcon)
            ? <span className="truncate text-xs text-muted-foreground">From {byName.get(footerIcon)!.extension.title}</span>
            : <code className="truncate font-mono text-xs text-muted-foreground">{footerIcon}</code>)}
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
function CategoryChips({ categories, extensions, chip, onChip }: {
  categories: string[]; extensions: { value: string; label: string }[]; chip: string; onChip: (chip: string) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  useSidewaysWheel(row)
  // A coss Toggle Group with one chip pressed at a time; pressing the pressed chip again keeps it.
  return <ToggleGroup ref={row} aria-label="Icon categories" value={[chip]} onValueChange={next => { const picked = next.at(-1); if (picked && picked !== chip) onChip(picked) }}
    className="-mx-2 flex w-auto justify-start gap-1.5 overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none]">
    {/* Extensions' own icons come right after Suggested, by the extension's title. */}
    {[{ value: suggestedChip, label: suggestedChip }, ...extensions,
      ...[...categories].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b)).map(name => ({ value: name, label: name }))].map(({ value: name, label }) => <ToggleGroupItem key={name} value={name}
      className="h-auto min-w-0 shrink-0 rounded-full border-0 bg-accent px-2.5 py-0.5 text-xs font-normal text-muted-foreground before:hidden hover:bg-accent hover:text-foreground data-pressed:bg-foreground data-pressed:text-background sm:h-auto sm:min-w-0 sm:text-xs">
      {label}
    </ToggleGroupItem>)}
  </ToggleGroup>
}

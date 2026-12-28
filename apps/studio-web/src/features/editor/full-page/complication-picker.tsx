// The complication picker (doc 39, direction A picked by Jimmy on 28 December 2026): the icon picker's popover, with a grid
// of readings and their values now. Search, a chip for each kind and integration, and the highlighted one named below.
import type { ResolvedComplication } from "@haku/contracts/widgets"
import {
  CalendarFavorite01Icon, CheckListIcon, Clock01Icon, DashboardSquare01Icon, MusicNote01Icon, ServerStack01Icon, SunCloud01Icon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactElement } from "react"
import { useWidgetIntegrations } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxInput, ComboboxPopup, ComboboxPrimitive } from "@/components/ui/combobox"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ProviderIcon } from "@/features/integrations/provider-icon"
import { useSidewaysWheel } from "@/lib/sideways-wheel"
import { cn } from "@/lib/utils"
import { ComplicationIcon } from "./complication-places"
import { searchReadings, suggestedReadings, type Reading, type ReadingGroup } from "./readings"

const suggestedId = "suggested"
const kindIcons: Record<string, IconSvgElement> = { time: Clock01Icon, weather: SunCloud01Icon, calendar: CalendarFavorite01Icon, tasks: CheckListIcon,
  media: MusicNote01Icon, haku: ServerStack01Icon, other: DashboardSquare01Icon }
/** Drawn at first, and again each time the end comes near: a home can have hundreds of devices. */
const step = 60

export function ComplicationPicker({ open, onOpenChange, groups, selected, read, onPick, onRemove, trigger, anchor, side }: {
  open: boolean; onOpenChange: (open: boolean) => void; groups: readonly ReadingGroup[]; selected: Reading | null
  read: (reading: Reading) => ResolvedComplication; onPick: (reading: Reading) => void; onRemove?: () => void
  trigger: ReactElement; anchor: ComponentProps<typeof ComboboxPopup>["anchor"]; side: "bottom" | "left"
}) {
  const [query, setQuery] = useState("")
  const [chip, setChip] = useState(suggestedId)
  const [highlighted, setHighlighted] = useState<Reading>()
  const [drawn, setDrawn] = useState(step)
  const searchLabelId = useId()
  const wanted = useDeferredValue(query)
  // What to suggest is settled as the picker opens, so a value arriving never moves the readings.
  const suggested = useMemo(() => suggestedReadings(groups.flatMap(group => group.items), item => !read(item).unavailable),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups.length, open])
  const found = useMemo((): ReadingGroup[] => {
    if (wanted.trim()) return searchReadings(groups, wanted)
    if (chip !== suggestedId) return groups.filter(group => group.id === chip)
    // Each reading shows once: a suggested one leaves its own group.
    const lead = new Set(suggested.map(item => item.id))
    const all = groups.flatMap(group => group.items)
    return [{ id: suggestedId, title: "Suggested", items: suggested.map(item => all.find(other => other.id === item.id) ?? item) },
      ...groups.map(group => ({ ...group, items: group.items.filter(item => !lead.has(item.id)) }))].filter(group => group.items.length)
  }, [wanted, chip, groups, suggested])
  const shown = useMemo(() => {
    let left = drawn
    return found.flatMap(group => {
      const items = group.items.slice(0, Math.max(0, left))
      left -= group.items.length
      return items.length ? [{ ...group, value: group.id, items }] : []
    })
  }, [found, drawn])
  const total = found.reduce((sum, group) => sum + group.items.length, 0)
  const footer = highlighted ?? selected
  const show = (change: () => void) => { change(); setDrawn(step); setHighlighted(undefined) }

  return <Combobox<Reading | null> grid items={shown} filteredItems={shown} filter={null} value={selected} open={open}
    onOpenChange={next => { if (next) show(() => { setQuery(""); setChip(suggestedId) }); onOpenChange(next) }}
    inputValue={query} onInputValueChange={next => show(() => setQuery(next))}
    itemToStringLabel={item => item?.name ?? ""} isItemEqualToValue={(item, value) => item?.id === value?.id}
    onItemHighlighted={item => setHighlighted(item ?? undefined)} onValueChange={item => { if (item) onPick(item) }}>
    {trigger}
    <ComboboxPopup anchor={anchor} side={side} align="start" sideOffset={side === "left" ? 12 : 10} className="w-96">
      <div className="grid gap-2 border-b p-2">
        <span id={searchLabelId} hidden>Search complications</span>
        <ComboboxInput showTrigger={false} size="sm" aria-labelledby={searchLabelId} placeholder="Search complications" />
        {query.trim()
          ? <p role="status" className="px-1 text-xs/6 text-muted-foreground">{total ? `${total.toLocaleString()} ${total === 1 ? "result" : "results"}` : "Nothing matches."}</p>
          : <GroupChips groups={groups} chip={chip} onChip={next => show(() => setChip(next))} />}
      </div>
      <ScrollArea key={query.trim() ? "search" : chip} overscrollContain scrollbarGutter scrollFade className="h-[min(20rem,calc(var(--available-height)-10rem))] min-h-32">
        <ComboboxPrimitive.List className="px-1.5 pb-1.5">
          {(group: ReadingGroup) => <ComboboxPrimitive.Group key={group.id} items={group.items} className="pt-1">
            <ComboboxPrimitive.GroupLabel className="px-1.5 pt-2 pb-1 font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">
              {group.title}<span className="tracking-normal normal-case opacity-72"> · {found.find(item => item.id === group.id)?.items.length}</span>
            </ComboboxPrimitive.GroupLabel>
            {pairs(group.items).map(row => <ComboboxPrimitive.Row key={row[0]!.id} className="grid grid-cols-2 gap-1">
              {row.map(item => <ReadingTile key={item.id} item={item} now={read(item)} />)}
            </ComboboxPrimitive.Row>)}
          </ComboboxPrimitive.Group>}
        </ComboboxPrimitive.List>
        {drawn < total && <More key={drawn} onNear={() => setDrawn(count => count + step)} />}
      </ScrollArea>
      {/* One height whether or not there is one to name, so the footer never jumps. */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-t px-3">
        {footer && <GroupIcon id={footer.group} />}
        <span className="grid min-w-0 flex-1">
          <span className={cn("truncate text-sm", !footer && "text-muted-foreground")}>{footer?.name ?? "Empty"}</span>
          {footer && <span className="truncate text-xs text-muted-foreground">{describe(footer, groups)}</span>}
        </span>
        {onRemove && <Button variant="ghost" size="sm" className="shrink-0 text-haku-secondary" onClick={onRemove}>Remove</Button>}
      </div>
    </ComboboxPopup>
  </Combobox>
}

/** Where a reading comes from, and what it is when its name doesn't say. */
function describe(item: Reading, groups: readonly ReadingGroup[]) {
  const from = groups.find(group => group.id === item.group)?.title
  return [from, item.name === item.manifest.title ? undefined : item.manifest.title].filter(Boolean).join(" · ")
}

function ReadingTile({ item, now }: { item: Reading; now: ResolvedComplication }) {
  const value = now.unavailable ? "—" : now.text
  return <ComboboxPrimitive.Item value={item} aria-label={`${item.name}, ${now.unavailable ? "unavailable" : value}`}
    className="group grid cursor-default grid-cols-1 gap-0.5 rounded-md px-2.5 py-2 outline-none data-highlighted:bg-accent data-selected:bg-primary data-selected:text-primary-foreground">
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground group-data-selected:text-inherit">
      <ComplicationIcon name={now.icon} className="size-4" /><span className="truncate">{item.name}</span>
    </span>
    <span className="truncate text-lg/6 font-medium tabular-nums">{value}</span>
  </ComboboxPrimitive.Item>
}

const pairs = (items: readonly Reading[]) => items.flatMap((_, index) => index % 2 ? [] : [items.slice(index, index + 2)])

/** Draws more once it nears view. */
function More({ onNear }: { onNear: () => void }) {
  const end = useRef<HTMLDivElement>(null)
  const near = useRef(onNear)
  near.current = onNear
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.at(-1)!.isIntersecting) near.current() }, { rootMargin: "400px" })
    observer.observe(end.current!)
    return () => observer.disconnect()
  }, [])
  return <div ref={end} className="h-px" />
}

/** An integration's logo, or the icon of a kind. */
function GroupIcon({ id }: { id: string }) {
  const integration = useWidgetIntegrations().data?.find(item => item.connections.includes(id))
  return kindIcons[id] ? <StudioIcon icon={kindIcons[id]} aria-hidden className="size-5 shrink-0 text-haku-secondary" />
    : <ProviderIcon provider={integration ?? { icon: null, iconUrl: null }} />
}

function GroupChips({ groups, chip, onChip }: { groups: readonly ReadingGroup[]; chip: string; onChip: (chip: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  useSidewaysWheel(row)
  return <ToggleGroup ref={row} aria-label="Kinds of complication" value={[chip]} onValueChange={next => { const picked = next.at(-1); if (picked && picked !== chip) onChip(picked) }}
    className="-mx-2 flex w-auto justify-start gap-1 overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none]">
    {[{ id: suggestedId, title: "Suggested" }, ...groups].map(({ id, title }) => <ToggleGroupItem key={id} value={id}
      className="h-7 min-w-0 shrink-0 gap-1.5 rounded-md border-0 px-2 text-xs font-normal text-muted-foreground before:hidden hover:bg-accent/60 data-pressed:bg-accent data-pressed:text-foreground sm:h-7 sm:min-w-0 sm:text-xs [&_img]:size-4 [&_svg]:size-4">
      {id !== suggestedId && <GroupIcon id={id} />}{title}
    </ToggleGroupItem>)}
  </ToggleGroup>
}

// A Full Page's places for complications in the inspector (doc 39): one row each with what it shows now, which opens the
// picker, as tapping the place on the canvas does.
import { newId } from "@haku/browser"
import { slotTexts } from "@haku/browser/widget-runtime"
import { HakuIcon } from "@haku/renderer-react"
import { isIconName } from "@haku/contracts"
import type { ResolvedComplication, WidgetManifest } from "@haku/contracts/widgets"
import { Settings02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
import { useContext, useEffect, useMemo, useRef } from "react"
import { useHouseholdDefaults } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { ComboboxTrigger } from "@/components/ui/combobox"
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { ComplicationCatalogContext, slotFill, useHostFormat, type PlacedComplication } from "../catalog"
import type { DraftWidget } from "../model"
import { useWidgetRegistry } from "../registry"
import { loadIconCatalog, useIconCatalog } from "../settings/icon-catalog"
import { fieldLabel } from "../settings/setting-field"
import type { BindableLight } from "../widget-inspector"
import { ComplicationOptions, hasOptions } from "./complication-options"
import { ComplicationPicker } from "./complication-picker"
import "./full-page.css"
import { complicationName, readingGroups, readingIn, readingsOf, type Reading } from "./readings"
import { placeNames, slotsOf } from "./slots"

/** The place a complication is being picked for. `onPage`: it was tapped on the canvas, so the picker opens there. */
export type OpenPlace = { widgetId: string; slot: string; onPage?: boolean }

/** What a complication shows now, as a display would write it. */
export function useReadingText(resources: readonly BindableLight[]) {
  const host = useHostFormat()
  const registry = useWidgetRegistry()
  const household = useHouseholdDefaults().data?.resolved
  return (item: Pick<Reading, "manifest" | "settings" | "bindings">): ResolvedComplication =>
    slotTexts({ it: slotFill(item.manifest, item, resources, registry, household) }, host).it!
}

/** A place as the canvas draws it: the one of a page's arrangements that shows. */
const placeOnPage = ({ widgetId, slot }: OpenPlace) =>
  [...document.querySelectorAll<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(widgetId)}"] .hw-slot[data-slot="${CSS.escape(slot)}"]`)]
    .find(item => item.getClientRects().length > 0)

export function ComplicationIcon({ name, className }: { name?: string; className?: string }) {
  return name && isIconName(name) ? <HakuIcon name={name} className={cn("shrink-0", className)} /> : <span aria-hidden className={cn("shrink-0", className)} />
}

export function ComplicationPlaces({ widget, manifest, resources, onEdit, open, onOpen }: {
  widget: DraftWidget; manifest: WidgetManifest; resources: readonly BindableLight[]; onEdit: (widget: DraftWidget) => void
  open?: OpenPlace; onOpen?: (place?: OpenPlace) => void
}) {
  useIconCatalog()
  useEffect(() => { void loadIconCatalog() }, [])
  const catalog = useContext(ComplicationCatalogContext)
  const read = useReadingText(resources)
  const names = useMemo(() => placeNames(manifest), [manifest])
  const list = useRef<HTMLUListElement>(null)
  const chosen = widget.complications ?? {}
  const set = (slot: string, item?: PlacedComplication) => {
    const { [slot]: _previous, ...rest } = chosen
    const next = item ? { ...rest, [slot]: item } : rest
    const { complications: _all, ...base } = widget
    onEdit(Object.keys(next).length ? { ...base, complications: next } : base)
  }
  // The place being filled is outlined on the canvas, whichever of the two opened the picker.
  useEffect(() => {
    if (!open) return
    const at = placeOnPage(open)
    if (at) at.dataset.picking = "true"
    return () => { if (at) delete at.dataset.picking }
  }, [open, widget.complications])
  return <section aria-labelledby="editor-slots-label" className="grid grid-cols-1 gap-2">
    <h3 id="editor-slots-label" className={fieldLabel}>Complications</h3>
    <ul ref={list} className="overflow-hidden rounded-lg border border-haku-divider bg-haku-raised">
      {slotsOf(manifest).map(([slot, declared]) => {
        const item = chosen[slot], entry = item && catalog.get(item.definitionId)
        const now = entry && read({ ...item, manifest: entry.manifest })
        const name = item ? entry ? complicationName(item, entry.title) : "Unavailable" : "Empty"
        const picking = open?.slot === slot
        return <li key={slot} className={cn("flex items-center border-b border-haku-divider last:border-b-0", picking && "bg-accent")}>
          <PlacePicker open={picking ? open : undefined} onOpen={next => onOpen?.(next ? { widgetId: widget.id, slot } : undefined)}
            accepts={declared.accepts} item={item} resources={resources} read={read}
            onPick={reading => set(slot, { id: newId(), definitionId: reading.definitionId, settings: reading.settings, bindings: reading.bindings })}
            onRemove={item && !declared.required ? () => set(slot) : undefined}
            label={`${names[slot]}: ${name}`}>
            {item ? <ComplicationIcon name={now?.icon} className="size-5" /> : <span aria-hidden className="size-5 shrink-0 rounded-md border border-dashed border-haku-tertiary" />}
            <span className="grid min-w-0 flex-1">
              <span className={cn("truncate text-sm", !item && "text-haku-secondary")} title={name}>{name}</span>
              <span className="truncate text-xs text-haku-secondary">{names[slot]}</span>
            </span>
            {now && <span className="max-w-18 shrink-0 truncate text-sm text-haku-secondary tabular-nums">{now.unavailable ? "—" : now.text}</span>}
            {!(entry && hasOptions(entry.manifest)) && <StudioIcon icon={UnfoldMoreIcon} className="mx-1 size-4 shrink-0 text-haku-secondary opacity-80" aria-hidden />}
          </PlacePicker>
          {item && entry && hasOptions(entry.manifest) && <Popover>
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="me-1 shrink-0 text-haku-secondary" aria-label={`Options for ${name}`} />}>
              <StudioIcon icon={Settings02Icon} className="size-4" />
            </PopoverTrigger>
            <PopoverPopup side="left" align="start" sideOffset={12} anchor={() => list.current} className="w-80">
              <ComplicationOptions item={item} entry={entry} resources={resources} onChange={next => set(slot, next)} />
            </PopoverPopup>
          </Popover>}
        </li>
      })}
    </ul>
  </section>
}

/** One place's row, which opens the picker beside it, or over the canvas when the place was tapped there. */
function PlacePicker({ open, onOpen, accepts, item, resources, read, onPick, onRemove, label, children }: {
  open?: OpenPlace; onOpen: (open: boolean) => void; accepts: readonly string[]; item?: PlacedComplication; resources: readonly BindableLight[]
  read: (item: Reading) => ResolvedComplication; onPick: (reading: Reading) => void; onRemove?: () => void; label: string; children: React.ReactNode
}) {
  const catalog = useContext(ComplicationCatalogContext)
  const household = useHouseholdDefaults().data?.resolved
  const row = useRef<HTMLButtonElement>(null)
  // Worked out only while it is open: a home can have hundreds of devices.
  const groups = useMemo(() => open ? readingGroups(readingsOf(catalog, accepts, resources, household)) : [], [open, catalog, accepts, resources, household])
  const selected = useMemo(() => readingIn(groups.flatMap(group => group.items), item) ?? null, [groups, item])
  const trigger = <ComboboxTrigger ref={row} aria-label={label}
    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-2 ps-2.5 pe-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">{children}</ComboboxTrigger>
  return <ComplicationPicker open={Boolean(open)} onOpenChange={onOpen} groups={groups} selected={selected} read={read}
    onPick={onPick} onRemove={onRemove && (() => { onRemove(); onOpen(false) })} trigger={trigger}
    anchor={() => open?.onPage && placeOnPage(open) || row.current} side={open?.onPage ? "bottom" : "left"} />
}

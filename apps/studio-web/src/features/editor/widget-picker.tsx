import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { flushSync } from "react-dom"
import { SearchField } from "@/components/haku/search-field"
import { hakuCapabilities, referenceProfile, type V1WidgetIntegration } from "@haku/contracts"
import { DisplaySurface } from "@haku/renderer-react"
import { assetSource } from "@haku/browser/sample-pictures"
import { StillWidgets, WidgetPreview as PackagePreview } from "@haku/renderer-react/widgets"
import { BulbIcon, Cancel01Icon, CheckListIcon, Clock01Icon, SlidersHorizontalIcon, DashboardSquare01Icon, GridViewIcon, MusicNote01Icon, ServerStack01Icon, SnowflakeIcon, SunCloud01Icon, ThermometerIcon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { StudioIcon } from "@/components/haku/icon"
import { useWidgetIntegrations } from "@/api/queries"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogClose, DialogDescription, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { ProviderIcon } from "@/features/integrations/provider-icon"
import { cn } from "@/lib/utils"
import { defaultFootprint, footprintKey, footprintsFor, isFullPageWidget, isPhotoWidget, isTimeWidget, lightKey, placementSizes, sizeChoicesFor, tileEnvironment, withPresets, type CatalogEntry, type WidgetCatalog } from "./catalog"
import type { Footprint } from "./placement"
import { useWidgetRegistry } from "./registry"

/** One widget at one tile size, as the picker offers it. Full Page pages and covers come from the page picker (doc 35). */
export type WidgetChoice = { entry: CatalogEntry; size: Footprint }
/** A catalog entry's own id in the picker: a preset (HAK-491) shares its widget's definition id. */
const entryId = (entry: CatalogEntry) => entry.preset ? `${entry.id}:${entry.preset.key}` : entry.id
const choiceId = (entry: CatalogEntry, size: Footprint) => `${entryId(entry)}:${size.cols}x${size.rows}`

export type Category = { id: string; label: string; icon: IconSvgElement }
export const categories: Category[] = [
  { id: "controls", label: "Controls", icon: SlidersHorizontalIcon },
  { id: "lights", label: "Lights", icon: BulbIcon },
  { id: "time", label: "Time & date", icon: Clock01Icon },
  { id: "tasks", label: "To-do lists", icon: CheckListIcon },
  { id: "media", label: "Media", icon: MusicNote01Icon },
  { id: "climate", label: "Climate", icon: SnowflakeIcon },
  { id: "weather", label: "Weather", icon: SunCloud01Icon },
  { id: "sensors", label: "Sensors", icon: ThermometerIcon },
  { id: "haku", label: "Haku", icon: ServerStack01Icon },
  { id: "other", label: "Other", icon: DashboardSquare01Icon },
]

/** An installed extension's own widgets have a section of their own (K20). */
const extensionCategory = (entry: CatalogEntry) => entry.extension ? `extension:${entry.extension.id}` : undefined

/** The installed extensions these entries come from, by name, with the id of each one's section. */
export function extensionsOf(entries: CatalogEntry[]) {
  const all = new Map(entries.flatMap(({ extension }) => extension ? [[extension.id, extension] as const] : []))
  return [...all.values()].sort((a, b) => a.title.localeCompare(b.title)).map(item => ({ id: `extension:${item.id}`, title: item.title, version: item.version }))
}

/** A connected integration, or an installed extension with widgets, as the picker groups by it. */
type WidgetIntegration = Pick<V1WidgetIntegration, "id" | "title" | "icon" | "iconUrl"> & Partial<Omit<V1WidgetIntegration, "id" | "title" | "icon" | "iconUrl">>

/**
 * Whether a widget goes under an integration: an extension's own widgets under that extension, and a built-in one under
 * every integration that can fill it. A widget that needs no integration, such as a clock, is under none.
 */
export function worksWith(entry: CatalogEntry, { id, capabilities = [], photos = false }: WidgetIntegration) {
  if (entry.extension) return entry.extension.id === id
  if (isPhotoWidget(entry.manifest)) return photos
  const inputs = Object.values(entry.manifest.inputs)
  const filled = inputs.filter(input => capabilities.includes(input.capability))
  return filled.length > 0 && inputs.every(input => input.optional || filled.includes(input))
}

/** The connected integrations, and the extensions whose widgets are installed but not connected, by name. */
export function integrationsOf(entries: CatalogEntry[], connected: V1WidgetIntegration[]): WidgetIntegration[] {
  const all = new Map<string, WidgetIntegration>(connected.map(item => [item.id, item]))
  for (const { extension } of entries) if (extension && !all.has(extension.id)) all.set(extension.id, { id: extension.id, title: extension.title, icon: null, iconUrl: null })
  return [...all.values()].sort((a, b) => a.title.localeCompare(b.title))
}

export function categoryOf(entry: CatalogEntry) {
  const extension = extensionCategory(entry)
  if (extension) return extension
  const capabilities = Object.values(entry.manifest.inputs).map(input => input.capability)
  if (capabilities.some(capability => capability.startsWith("control.") || capability === "cover.position.v1" || capability === "fan.control.v1")) return "controls"
  if (capabilities.includes("light.power.v1") || capabilities.includes("light.control.v1") || capabilities.includes("light.warmth.v1")) return "lights"
  if (capabilities.includes("climate.control.v1")) return "climate"
  if (capabilities.includes("weather.forecast.v1")) return "weather"
  if (capabilities.some(capability => capability === "sensor.number.v1" || capability === "sensor.state.v1")) return "sensors"
  if (capabilities.includes("media.playback.v1") || isPhotoWidget(entry.manifest)) return "media"
  if (capabilities.includes("tasks.list.v1")) return "tasks"
  if (capabilities.includes("calendar.events.v1") || capabilities.includes("calendar.range.v1")) return "time"
  if (isTimeWidget(entry.manifest)) return "time"
  if (capabilities.some(capability => hakuCapabilities.has(capability))) return "haku"
  return "other"
}

/**
 * A catalog widget at a footprint (its default unless given), drawn from its own preview data (doc 30) on the
 * reference grid and scaled into a card. Never a Setup or empty tile (HAK-248).
 */
/** Header shared by the Add widgets and Add page pickers: title and close button on one row, ruled off from the list that scrolls under it. */
export function PickerHeader({ title, description }: { title: string; description: string }) {
  return <div className="flex items-center justify-between gap-4 border-b border-haku-divider-subtle py-3 ps-7 pe-4">
    <DialogTitle className="text-xl leading-8 font-normal">{title}</DialogTitle>
    <DialogDescription className="sr-only">{description}</DialogDescription>
    <DialogClose aria-label="Close" render={<Button size="icon" variant="ghost" />}><StudioIcon icon={Cancel01Icon} /></DialogClose>
  </div>
}

export function WidgetThumbnail({ entry, scale = 0.75, footprint }: { entry: CatalogEntry; scale?: number; footprint?: Footprint }) {
  // With the extension capabilities displays have, so an extension's widget draws, not "Incompatible binding" (HAK-362).
  const registry = useWidgetRegistry()
  const size = footprint ?? (isFullPageWidget(entry) ? { cols: 0, rows: 0 } : defaultFootprint(footprintsFor(entry)))
  const env = tileEnvironment(referenceProfile, size.cols, size.rows)
  // A Full Page widget is drawn as the whole reference screen, smaller.
  const drawn = size.cols ? scale : scale * 0.4
  // Not clipped: the scaled widget overflows its layout box only by its drop shadow, which must keep its rounded shape.
  const box = useRef<HTMLDivElement>(null)
  const near = useNearView(box)
  return <div ref={box} style={{ width: env.width * drawn, height: env.height * drawn, textAlign: "start" }}>
    {!near ? <div className="size-full rounded-[18px] bg-haku-divider-subtle" /> : <div inert className="[&>[data-haku-display-theme]]:size-full" style={{ width: env.width, height: env.height, transform: `scale(${drawn})`, transformOrigin: "top left" }}>
      <StillWidgets still><DisplaySurface><PackagePreview manifest={entry.manifest} footprint={footprintKey(size.cols, size.rows)} registry={registry} resolveAsset={assetSource} env={{ ...env, theme: "dark" }} /></DisplaySurface></StillWidgets>
    </div>}
  </div>
}

/** The element that scrolls `element`, so a thumbnail can load a screen ahead of it; none: the page. */
function scrollerOf(element: HTMLElement) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement)
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
  return null
}

/** Thumbnails waiting to draw, in the order they came near view. */
const waiting = new Set<() => void>()
let drawing = 0
/** Draws waiting thumbnails for a few milliseconds of each frame, so a screenful of them never holds up the page. */
function drawWaiting() {
  const start = performance.now()
  for (const draw of waiting) {
    waiting.delete(draw)
    flushSync(draw)
    if (performance.now() - start > 6) break
  }
  drawing = waiting.size ? requestAnimationFrame(drawWaiting) : 0
}

/**
 * False while a picker's dialog first shows, then true: the frame, navigation and buttons open at once, and the cards
 * render after them without blocking the page.
 */
export const useCardsReady = () => useDeferredValue(true, false)

/**
 * Whether an element has come within a screen of what its scroller shows; true from then on. Lets a long list mount its
 * widget drawings as they near view, a few each frame, rather than all at once; one scrolled past before its turn is
 * skipped. Without IntersectionObserver (tests) everything draws.
 */
function useNearView(ref: RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined")
  useEffect(() => {
    const element = ref.current
    if (!element || near) return
    const draw = () => setNear(true)
    const observer = new IntersectionObserver(entries => {
      if (!entries.at(-1)!.isIntersecting) return void waiting.delete(draw)
      waiting.add(draw)
      drawing ||= requestAnimationFrame(drawWaiting)
    },
      { root: scrollerOf(element), rootMargin: "100% 0px" })
    observer.observe(element)
    return () => { observer.disconnect(); waiting.delete(draw) }
  }, [ref, near])
  return near
}

/**
 * Add widgets (Haku Flows E1): browse installed widgets by integration or by category, search them, pick several at once and add them
 * together. Each widget shows every size it offers, its default first; a widget is added at the size picked. New
 * widgets go on the target page where they fit; any that don't fit land on the work board.
 */
export function WidgetPicker({ open, onOpenChange, catalog, pageName, onAdd }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  catalog: WidgetCatalog
  pageName?: string
  onAdd: (choices: WidgetChoice[]) => void
}) {
  // Read before the picker opens, so its groups are there from the start.
  const integrations = useWidgetIntegrations().data ?? noIntegrations
  // The picker's contents are only built while it is open: the editor redraws often, and building every card each
  // time cost the canvas more than anything but the widgets themselves.
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogPopup showCloseButton={false} className="max-w-[min(960px,calc(100vw-2rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(960px,calc(100vw-2rem))]">
      <PickerContents catalog={catalog} connected={integrations} pageName={pageName} onAdd={onAdd} close={() => onOpenChange(false)} />
    </DialogPopup>
  </Dialog>
}

/**
 * One card per declared layout, the default size's first: a range (doc 36) shows once, at the size it is added at
 * (the default when the range holds it, else its smallest), and resizes freely on the canvas.
 */
function choices(entry: CatalogEntry): (WidgetChoice & { id: string; label: string })[] {
  const first = placementSizes(entry)[0]!
  return sizeChoicesFor(entry).map(({ cols, rows }) => {
    const holdsFirst = first.cols >= cols[0] && first.cols <= cols[1] && first.rows >= rows[0] && first.rows <= rows[1]
    const size = holdsFirst ? first : { cols: cols[0], rows: rows[0] }
    const label = cols[0] === cols[1] && rows[0] === rows[1] ? `${size.cols}×${size.rows}` : `${cols[0]}×${rows[0]}–${cols[1]}×${rows[1]}`
    return { entry, size, id: choiceId(entry, size), label, holdsFirst }
  }).sort((a, b) => Number(b.holdsFirst) - Number(a.holdsFirst)).map(({ holdsFirst: _, ...choice }) => choice)
}

/** One widget in the list: its name and a card per size. A component of its own, so the list can render in steps. */
function WidgetRow({ entry, chosen, toggle }: { entry: CatalogEntry; chosen: string[]; toggle: (id: string) => void }) {
  return <div role="group" aria-label={entry.title} className="grid gap-2">
    {/* A preset names the widget it starts, so it reads as a ready-made use, not another widget. */}
    <h4 className="text-sm">{entry.title}{entry.preset && <span className="ms-2 text-haku-secondary">{entry.preset.widget}</span>}</h4>
    <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
      {choices(entry).map(({ size, id, label }) => {
        const picked = chosen.includes(id)
        return <div key={id} className="grid justify-items-start gap-2">
          {/* The checkbox is the control; the drawing is a pointer target only, and holds the widget's own buttons. */}
          <div aria-hidden onClick={() => toggle(id)}
            className={cn("cursor-pointer rounded-[18px] p-1 outline-2 outline-offset-0 transition-[outline-color]",
              picked ? "outline outline-[var(--editor-placement-accent,#4cd2ab)]" : "outline outline-transparent hover:outline-haku-divider")}>
            <WidgetThumbnail entry={entry} footprint={size} />
          </div>
          <label className="flex items-center gap-2 font-mono text-xs text-haku-secondary">
            <Checkbox checked={picked} onCheckedChange={() => toggle(id)} aria-label={`${entry.title} ${label}`} />
            {label}
          </label>
        </div>
      })}
    </div>
  </div>
}

const noIntegrations: V1WidgetIntegration[] = []

/** Everything inside the open picker; its search, category and choices start afresh each time the picker opens. */
function PickerContents({ catalog, connected, pageName, onAdd, close }: {
  catalog: WidgetCatalog; connected: V1WidgetIntegration[]; pageName?: string; onAdd: (choices: WidgetChoice[]) => void; close: () => void
}) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string>("all")
  const [chosen, setChosen] = useState<string[]>([])
  const ready = useCardsReady()
  // The Light widget is retired once the basic controls are installed (ADR-033); placed Lights still render. Widgets
  // with only a Full Page layout are in the page picker instead (doc 35). Each preset (HAK-491) is an entry of its own,
  // in its widget's category.
  const entries = useMemo(() => {
    const all = [...catalog.values()].filter(entry => !isFullPageWidget(entry))
    const retired = all.some(entry => entry.key === "haku.slider") ? new Set([lightKey]) : new Set<string>()
    return all.filter(entry => !retired.has(entry.key)).flatMap(withPresets).sort((a, b) => a.title.localeCompare(b.title))
  }, [catalog])
  const integrations = integrationsOf(entries, connected).map(item => ({ id: `integration:${item.id}`, label: item.title,
    icon: <ProviderIcon provider={item} />, entries: entries.filter(entry => worksWith(entry, item)) }))
  const builtIn = categories.map(item => ({ id: item.id, label: item.label, icon: <StudioIcon icon={item.icon} />,
    entries: entries.filter(entry => categoryOf(entry) === item.id) }))
  const groups = [
    { label: undefined, items: [{ id: "all", label: "All widgets", icon: <StudioIcon icon={GridViewIcon} />, entries }] },
    { label: "Integrations", items: integrations.filter(item => item.entries.length) },
    { label: "Built in", items: builtIn.filter(item => item.entries.length) },
  ].filter(group => group.items.length)
  // An integration that is disconnected while picked falls back to every widget.
  const picked = groups.flatMap(group => group.items).find(item => item.id === category) ?? groups[0]!.items[0]!
  const term = query.trim().toLowerCase()
  // A category's name finds its widgets too, so "weather" finds Now, Today and the forecasts.
  const visible = picked.entries.filter(entry => !term
    || `${entry.title} ${entry.preset?.widget ?? ""} ${entry.extension?.title ?? ""} ${categories.find(item => item.id === categoryOf(entry))?.label ?? ""}`.toLowerCase().includes(term) || entry.key.includes(term))
  // Extension widgets come first, one section per extension (K20); built-in widgets follow by category.
  const sections = [
    ...extensionsOf(entries).map(item => ({ id: item.id, label: `${item.title} · Extension ${item.version}` })),
    ...categories,
  ].map(({ id, label }) => ({ id, label, entries: visible.filter(entry => categoryOf(entry) === id) })).filter(section => section.entries.length)
  const selection = !chosen.length ? [] : entries.flatMap(choices).filter(choice => chosen.includes(choice.id))

  function toggle(id: string) {
    setChosen(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }

  return <>
    {/* A fixed height keeps the footer in view; the nav and the widget list scroll on their own. */}
    <div className="grid h-[min(1100px,calc(100dvh-4rem))] grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
      <nav aria-label="Widget categories" className="grid min-h-0 content-start gap-1 overflow-x-hidden overflow-y-auto border-e border-haku-divider-subtle bg-shell p-3">
        <SearchField label="Search widgets" value={query} onSearch={setQuery} className="mb-2" />
        {groups.map(group => <div key={group.label ?? "all"} role="group" aria-label={group.label} className="grid min-w-0 gap-1">
          {group.label && <h3 aria-hidden className="px-2 pt-3 pb-1 text-xs text-haku-secondary">{group.label}</h3>}
          {group.items.map(item => {
            const on = item === picked
            return <Button key={item.id} variant={on ? "secondary" : "ghost"} aria-pressed={on}
              className="w-full min-w-0 justify-start gap-2.5 px-2 font-normal aria-pressed:text-active-tool" onClick={() => setCategory(item.id)}>
              <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center", on ? "text-active-tool [&_svg]:text-active-tool" : "text-haku-secondary")}>{item.icon}</span>
              <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
              <span className="ms-auto font-mono text-xs text-haku-secondary">{item.entries.length}</span>
            </Button>
          })}
        </div>)}
      </nav>
      <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto]">
        <PickerHeader title="Add widgets" description={`Choose widgets for ${pageName ?? "this display"}.`} />
        <div className="min-h-0 overflow-y-auto px-7 py-4">
          {!ready ? null : sections.length ? sections.map(section => <section key={section.id} aria-label={section.label} className="mb-6">
            <h3 className="mb-3 font-mono text-xs tracking-wider text-haku-secondary uppercase">{section.label}</h3>
            {/* One row per widget: its name, then every size it offers, default first (E1). */}
            <div className="grid gap-5">
              {section.entries.map(entry => <WidgetRow key={entryId(entry)} entry={entry} chosen={chosen} toggle={toggle} />)}
            </div>
          </section>) : <p className="py-10 text-center text-haku-secondary">No widgets match “{query}”.</p>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-haku-divider-subtle px-7 py-4">
          <p role="status" className="text-sm text-haku-secondary">{selection.length ? `${selection.length} selected` : "Choose one or more widgets."}</p>
          <div className="flex gap-2">
            <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
            <Button variant="jade" disabled={!selection.length} onClick={() => { onAdd(selection); close() }}>
              {selection.length > 1 ? `Add ${selection.length} widgets` : "Add widget"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  </>
}

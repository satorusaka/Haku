import { useMemo, useState } from "react"
import { referenceProfile } from "@haku/contracts"
import { isEventKind, v3EventKinds, type V3EventKind } from "@haku/contracts/v3"
import { GridViewIcon, Layers01Icon, Notification01Icon, Search01Icon, SquareIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioPrimitive } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import { fullPageFootprint, type CatalogEntry, type WidgetCatalog } from "./catalog"
import { categories, categoryOf, WidgetThumbnail } from "./widget-picker"

/** What the page picker adds (doc 35): an empty grid page, a Full Page page for a widget, or the cover for an event. */
export type PageChoice = { type: "grid" } | { type: "full"; entry: CatalogEntry } | { type: "cover"; entry: CatalogEntry; kind: V3EventKind }

const choiceId = (choice: PageChoice) => choice.type === "grid" ? "grid" : choice.type === "full" ? `full:${choice.entry.id}` : `cover:${choice.entry.id}:${choice.kind}`
const hasPageLayout = (entry: CatalogEntry) => entry.manifest.layouts.some(layout => layout.footprint === "page")
/** A screen card is the reference display at this scale, the size a Full Page thumbnail draws at. */
const cardScale = 0.3

/**
 * Add page (doc 35, HAK-380): the widget picker's sheet, search and grouping for pages. A grid page, Full Page widgets
 * by catalog section, and covers, one per event a widget presents. One pick per open; the page goes after the selected
 * one. Screen-shaped cards draw each widget's preview on the dark theme canvas.
 */
export function PagePicker({ open, onOpenChange, catalog, covers, onAdd }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  catalog: WidgetCatalog
  /** Event kinds that already have a cover page; picking another replaces it. */
  covers: ReadonlySet<string>
  onAdd: (choice: PageChoice) => void
}) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("all")
  const [chosen, setChosen] = useState<string>()
  const pageEntries = useMemo(() => [...catalog.values()].filter(hasPageLayout).sort((a, b) => a.title.localeCompare(b.title)), [catalog])
  const term = query.trim().toLowerCase()
  const matches = (text: string) => !term || text.toLowerCase().includes(term)
  const fullChoices = pageEntries.map(entry => ({ type: "full" as const, entry }))
  const coverChoices = pageEntries.flatMap(entry => (entry.manifest.presents ?? []).flatMap(({ event }) =>
    isEventKind(event) ? [{ type: "cover" as const, entry, kind: event }] : []))
  const grid: PageChoice = { type: "grid" }
  // Full Page widgets group by the widget picker's sections; grid and covers are sections of their own.
  const fullSections = categories.map(item => ({ id: `full:${item.id}`, label: item.label, icon: item.icon,
    choices: fullChoices.filter(choice => categoryOf(choice.entry) === item.id) as PageChoice[] })).filter(section => section.choices.length)
  const all = [
    { id: "grid", label: "Grid page", icon: SquareIcon, choices: [grid] },
    ...fullSections.map(section => ({ ...section, label: `Full Page · ${section.label}` })),
    { id: "covers", label: "Covers", icon: Notification01Icon, choices: coverChoices as PageChoice[] },
  ].filter(section => section.choices.length)
  const label = (choice: PageChoice) => choice.type === "grid" ? "Grid page" : choice.type === "full" ? choice.entry.title : `${v3EventKinds[choice.kind].title} · ${choice.entry.title}`
  const sections = all.filter(section => category === "all" || section.id === category)
    .map(section => ({ ...section, choices: section.choices.filter(choice => matches(label(choice))) }))
    .filter(section => section.choices.length)
  const picked = all.flatMap(section => section.choices).find(choice => choiceId(choice) === chosen)

  function close(next: boolean) {
    if (!next) { setChosen(undefined); setQuery(""); setCategory("all") }
    onOpenChange(next)
  }
  function add(choice: PageChoice) {
    onAdd(choice)
    close(false)
  }

  return <Dialog open={open} onOpenChange={close}>
    <DialogPopup className="max-w-[min(960px,calc(100vw-2rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(960px,calc(100vw-2rem))]">
      <div className="grid h-[min(640px,calc(100dvh-2rem))] grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <nav aria-label="Page kinds" className="grid min-h-0 content-start gap-1 overflow-x-hidden overflow-y-auto border-e border-haku-divider-subtle bg-shell p-3">
          <label className="relative mb-2 block">
            <span className="sr-only">Search pages</span>
            <StudioIcon icon={Search01Icon} className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-haku-secondary" />
            <Input type="search" placeholder="Search pages" className="ps-8" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          {[{ id: "all", label: "All pages", icon: Layers01Icon, choices: all.flatMap(section => section.choices) }, ...all].map(item =>
            <Button key={item.id} variant={category === item.id ? "secondary" : "ghost"} aria-pressed={category === item.id}
              className="w-full min-w-0 justify-start gap-2.5 px-2 font-normal aria-pressed:text-active-tool" onClick={() => setCategory(item.id)}>
              <StudioIcon icon={item.icon} className={category === item.id ? "text-active-tool" : "text-haku-secondary"} />
              <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
              <span className="ms-auto font-mono text-xs text-haku-secondary">{item.choices.length}</span>
            </Button>)}
        </nav>
        <div className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto]">
          <div className="px-7 pt-6">
            <DialogTitle className="text-xl font-normal">Add page</DialogTitle>
            <DialogDescription className="sr-only">Choose a grid page, a Full Page widget, or a cover.</DialogDescription>
          </div>
          <RadioGroup aria-label="Pages" value={chosen ?? ""} onValueChange={id => setChosen(id as string)} className="block min-h-0 overflow-y-auto px-7 py-4">
            {sections.length ? sections.map(section => <section key={section.id} aria-label={section.label} className="mb-6">
              <h3 className="mb-3 font-mono text-xs tracking-wider text-haku-secondary uppercase">{section.label}</h3>
              <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
                {section.choices.map(choice => {
                  const id = choiceId(choice)
                  const on = chosen === id
                  const replaces = choice.type === "cover" && covers.has(choice.kind)
                  return <RadioPrimitive.Root key={id} value={id} nativeButton render={<button type="button" />} onDoubleClick={() => add(choice)}
                    className="group/page grid cursor-pointer justify-items-start gap-2 text-start outline-none">
                    <span className={cn("block rounded-[14px] p-1 outline-2 transition-[outline-color] group-focus-visible/page:ring-2 group-focus-visible/page:ring-ring",
                      on ? "outline outline-[var(--editor-placement-accent,#4cd2ab)]" : "outline outline-transparent hover:outline-haku-divider")}>
                      <ScreenCard choice={choice} />
                    </span>
                    <span className="grid gap-0.5">
                      <span className="text-sm">{choice.type === "cover" ? v3EventKinds[choice.kind].title : label(choice)}</span>
                      <span className="font-mono text-xs text-haku-secondary">{choice.type === "grid" ? "Empty · add widgets to it"
                        : choice.type === "cover" ? replaces ? `${choice.entry.title} · Replaces your current cover` : `${choice.entry.title} · Shows while it lasts`
                          : "Full Page"}</span>
                    </span>
                  </RadioPrimitive.Root>
                })}
              </div>
            </section>) : <p className="py-10 text-center text-haku-secondary">No pages match “{query}”.</p>}
          </RadioGroup>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-haku-divider-subtle px-7 py-4">
            <p role="status" className="text-sm text-haku-secondary">{!picked ? "Choose a page."
              : picked.type === "cover" ? `Shows above your pages while ${v3EventKinds[picked.kind].title.toLowerCase()} lasts.`
                : "Goes after the selected page."}</p>
            <div className="flex gap-2">
              <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
              <Button variant="jade" disabled={!picked} onClick={() => picked && add(picked)}>{picked?.type === "cover" ? "Add cover" : "Add page"}</Button>
            </div>
          </div>
        </div>
      </div>
    </DialogPopup>
  </Dialog>
}

/** A screen-shaped card: the widget's Full Page preview, or an empty grid. */
function ScreenCard({ choice }: { choice: PageChoice }) {
  const width = referenceProfile.widthCssPx * cardScale, height = referenceProfile.heightCssPx * cardScale
  return <span className="block overflow-hidden rounded-[10px] bg-[#0b0c0e]" style={{ width, height }}>
    {choice.type === "grid" ? <span aria-hidden className="grid size-full place-items-center text-[#ffffff52]"
      style={{ backgroundImage: "radial-gradient(circle, #ffffff33 1px, transparent 1.5px)", backgroundSize: `${width / 10}px ${height / 6}px`, backgroundPosition: "center" }}>
      <StudioIcon icon={GridViewIcon} className="size-6" />
    </span> : <WidgetThumbnail entry={choice.entry} footprint={fullPageFootprint} />}
  </span>
}

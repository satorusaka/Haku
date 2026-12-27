import { chosenPhotosMax } from "@haku/contracts"
import type { LabelledPick, PhotoPreview } from "@haku/contracts"
import { AlbumIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { SearchField } from "@/components/haku/search-field"
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerFooter, DrawerHeader, DrawerPopup, DrawerTitle } from "@/components/ui/drawer"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectGroup, SelectGroupLabel, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { columnLabel } from "@/features/integrations/integration-state"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { usePhotoCollections, usePhotos } from "./photo-data"
import { chosenPick, groupCollections, photoCount, photoDays, type Collection, type Photo } from "./photos"

type Props = {
  integrationId: string; value: LabelledPick[]; onDone: (picks: LabelledPick[]) => void
  /** Whether the source finds photos by text. */
  search: boolean
  /** Small copies of photos chosen before, by the source's own ids. */
  thumbnails?: PhotoPreview["chosen"]
}

/** The most photos the strip under the grid shows. */
const stripMax = 20
const searchDelayMs = 350

/** Ticks single photos of a source, which stay as chosen: a dialog, or a drawer on a phone. */
export function PhotoPicker({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const phone = useMediaQuery("(width < 768px)")
  // The body mounts with the popup, so every opening starts from what is saved.
  if (phone) return <Drawer open={open} onOpenChange={onOpenChange}>
    <DrawerPopup showBar showCloseButton className="h-[92dvh]"><Body {...props} phone onCancel={() => onOpenChange(false)} /></DrawerPopup>
  </Drawer>
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogPopup bottomStickOnMobile={false} className="h-[720px] max-w-[980px]"><Body {...props} onCancel={() => onOpenChange(false)} /></DialogPopup>
  </Dialog>
}

/** What was typed, once typing pauses. Clearing it counts at once. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), searchDelayMs)
    return () => clearTimeout(timer)
  }, [text])
  return text ? settled : ""
}

/**
 * A day's place in the grid. The browser skips days out of view (`content-visibility`), which keeps an album of
 * thousands quick, so each says about how tall it is. Skipping rules out a subgrid and clips to the padding, where a
 * chosen photo's ring is drawn.
 */
function daySize(photos: number, across: number, labelled: boolean) {
  const columns = Math.min(photos, across), tile = across === 3 ? 116 : 177
  return { gridColumn: `span ${columns}`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    containIntrinsicBlockSize: `auto ${Math.ceil(photos / columns) * tile + (labelled ? 28 : 0)}px` }
}

function Body({ integrationId, value, phone, search: searchable, thumbnails = [], onDone, onCancel }: Props & { phone?: boolean; onCancel: () => void }) {
  const [ids, setIds] = useState(() => value.map(pick => pick.id!))
  // Photos ticked here, so the strip can draw them after another collection is opened.
  const [seen, setSeen] = useState<Record<string, string>>({})
  const [chosenPath, setPath] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const search = useSettled(typed.trim())
  const listed = usePhotoCollections(integrationId)
  const collections = listed.collections.filter(item => item.path !== undefined)
  // The first one with something to look at. An empty Favourites would be a poor start.
  const path = chosenPath ?? (collections.find(item => item.thumbnail) ?? collections[0])?.path ?? null
  const found = usePhotos(integrationId, path, search)

  const picture = (id: string) => seen[id] ?? thumbnails.find(item => item.id === id)?.thumbnail
  const full = ids.length >= chosenPhotosMax
  // Kept the same between renders, so a tick draws one tile again and not an album of thousands.
  const toggle = useCallback(({ id, thumbnail }: Photo) => {
    setSeen(now => ({ ...now, [id]: thumbnail }))
    setIds(now => now.includes(id) ? now.filter(item => item !== id) : [...now, id])
  }, [])
  const on = useMemo(() => new Set(ids), [ids])
  const openCollection = (next: string) => { setPath(next); setTyped("") }

  const field = searchable && <SearchField label="Search photos" value={typed} onSearch={setTyped} />
  const waiting = listed.isPending && !search || found.isPending && (search !== "" || path !== null) || typed.trim() !== "" && search !== typed.trim()
  const problem = !search && listed.isError ? listed : found.isError ? found : null
  // What a search finds comes best match first, so days would only break it up.
  const days = useMemo(() => search ? [{ label: null, photos: found.photos }] : photoDays(found.photos, new Date().getFullYear()), [search, found.photos])
  const across = phone ? 3 : 4, columns = phone ? "grid-cols-3 gap-x-1.5" : "grid-cols-4 gap-x-2"
  const grid = <div className="grid gap-5">
    {waiting ? <div role="status" aria-label="Loading photos" className={cn("grid", columns, phone ? "gap-y-1.5" : "gap-y-2")}>
      {Array.from({ length: 12 }, (_, index) => <Skeleton key={index} className="aspect-square rounded-lg" />)}
    </div> : found.photos.length > 0 && <div className={cn("grid gap-y-5", columns)}>
      {/* A day with few photos takes only the columns it needs, so quiet days share a row. */}
      {days.map(({ label, photos }, index) => <section key={index} aria-label={label ?? "Photos"} style={daySize(photos.length, across, label !== null)}
        className={cn("-m-1 grid content-start p-1 [content-visibility:auto]", phone ? "gap-1.5" : "gap-2")}>
        {label && <h3 className={cn("col-span-full truncate text-haku-secondary", phone ? "text-xs" : "text-sm")} title={label}>{label}</h3>}
        {photos.map(photo => <Tile key={photo.id} photo={photo} day={label} on={on.has(photo.id)} disabled={full && !on.has(photo.id)} onToggle={toggle} />)}
      </section>)}
    </div>}
    {!waiting && problem && <Alert variant="error"><AlertTitle>{problemMessage(problem.error)}</AlertTitle>
      <AlertAction><Button variant="outline" size="sm" onClick={() => void (problem === found && found.photos.length ? found.fetchNextPage() : problem.refetch())}>Try again</Button></AlertAction>
    </Alert>}
    {!waiting && !problem && !found.photos.length && !found.hasNextPage && <p className="py-8 text-center text-sm text-haku-secondary">{search ? "No matches" : "No photos"}</p>}
    {!waiting && !problem && found.hasNextPage && <More key={found.photos.length} busy={found.isFetchingNextPage} onMore={() => void found.fetchNextPage()} />}
  </div>

  const strip = ids.length > 0 && <div role="group" aria-label="Chosen photos" className="flex min-w-0 items-center gap-1.5 overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]">
    {ids.slice(0, stripMax).map(id => <button key={id} type="button" aria-label="Remove photo" title="Remove photo" onClick={() => setIds(now => now.filter(item => item !== id))}
      className="relative grid size-10 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-md bg-haku-raised outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Picture src={picture(id)} size={16} />
    </button>)}
    {ids.length > stripMax && <span className="shrink-0 px-1 text-xs text-haku-secondary">+{ids.length - stripMax}</span>}
  </div>
  const summary = <span aria-live="polite" className="shrink-0 text-sm text-haku-secondary">{full ? `${photoCount(ids.length)}, the most you can choose` : ids.length ? photoCount(ids.length) : ""}</span>
  const done = <Button disabled={!ids.length} onClick={() => onDone(ids.map(chosenPick))}>Done</Button>

  if (phone) return <>
    <DrawerHeader className="pe-14"><DrawerTitle>Choose photos</DrawerTitle></DrawerHeader>
    <div className="grid gap-2 px-6 pb-3">{field}{!typed && <CollectionSelect collections={collections} path={path} onOpen={openCollection} />}</div>
    <ScrollArea key={search || path} className="min-h-0 flex-1" overscrollContain scrollFade><div className="px-6 pb-4">{grid}</div></ScrollArea>
    <DrawerFooter className="flex-col sm:flex-col">{ids.length > 0 && <div className="flex items-center gap-3">{strip}{summary}</div>}{done}</DrawerFooter>
  </>
  return <>
    <DialogHeader className="pe-14"><DialogTitle>Choose photos</DialogTitle></DialogHeader>
    <div className="grid min-h-0 flex-1 grid-cols-[248px_minmax(0,1fr)] border-t border-haku-divider-subtle">
      <ScrollArea className="min-h-0 border-e border-haku-divider-subtle" scrollFade><nav aria-label="Collections" className="grid gap-4 p-3">
        {listed.isPending && Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-10 rounded-lg" />)}
        {groupCollections(collections, "").map(({ group, items }) => <section key={group} aria-label={group} className="grid gap-0.5">
          <h3 className={cn(columnLabel, "px-2 pb-1")}>{group}</h3>
          {items.map(item => <CollectionRow key={item.path} item={item} on={!typed && item.path === path} onOpen={() => openCollection(item.path!)} />)}
        </section>)}
      </nav></ScrollArea>
      <div className="flex min-h-0 flex-col">
        {field && <div className="p-4 pb-3">{field}</div>}
        <ScrollArea key={search || path} className="min-h-0 flex-1" overscrollContain scrollFade><div className={cn("px-4 pb-4", !field && "pt-4")}>{grid}</div></ScrollArea>
      </div>
    </div>
    <DialogFooter className="sm:items-center"><div className="me-auto flex min-w-0 items-center gap-3">{strip}{summary}</div>
      <Button variant="ghost" onClick={onCancel}>Cancel</Button>{done}</DialogFooter>
  </>
}

function Picture({ src, size }: { src?: string; size: number }) {
  return <>
    <StudioIcon icon={AlbumIcon} size={size} className="text-haku-tertiary" />
    {src && <img alt="" src={src} loading="lazy" className="absolute inset-0 size-full object-cover" onError={event => { event.currentTarget.hidden = true }} />}
  </>
}

function CollectionRow({ item, on, onOpen }: { item: Collection; on: boolean; onOpen: () => void }) {
  return <button type="button" aria-current={on || undefined} onClick={onOpen}
    className={cn("flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", on && "bg-accent")}>
    <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-haku-raised"><Picture src={item.thumbnail} size={14} /></span>
    <span className="min-w-0 flex-1 truncate">{item.label}</span>
    {item.count !== undefined && <span className="text-xs text-haku-secondary tabular-nums">{item.count.toLocaleString("en")}</span>}
  </button>
}

function CollectionSelect({ collections, path, onOpen }: { collections: Collection[]; path: string | null; onOpen: (path: string) => void }) {
  return <Select items={collections.map(item => ({ value: item.path!, label: item.label }))} value={path} onValueChange={next => { if (next !== null) onOpen(next) }}>
    <SelectTrigger aria-label="Collection"><SelectValue /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false}>{groupCollections(collections, "").map(({ group, items }) => <SelectGroup key={group}>
      <SelectGroupLabel>{group}</SelectGroupLabel>
      {items.map(item => <SelectItem key={item.path} value={item.path!}>{item.label}</SelectItem>)}
    </SelectGroup>)}</SelectPopup>
  </Select>
}

const Tile = memo(function Tile({ photo, day, on, disabled, onToggle }: { photo: Photo; day: string | null; on: boolean; disabled: boolean; onToggle: (photo: Photo) => void }) {
  return <button type="button" role="checkbox" aria-checked={on} aria-label={photo.label ?? (day ? `Photo, ${day}` : "Photo")} disabled={disabled} onClick={() => onToggle(photo)}
    className={cn("relative grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-lg bg-haku-raised ring-offset-2 ring-offset-popover outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-64",
      on && "ring-2 ring-foreground")}>
    <Picture src={photo.thumbnail} size={22} />
    <span aria-hidden className={cn("absolute end-1.5 top-1.5 grid size-6 place-items-center rounded-full border", on ? "border-white bg-white text-black" : "border-white/80 bg-black/25")}>
      {on && <StudioIcon icon={Tick02Icon} size={14} strokeWidth={3} />}
    </span>
  </button>
})

/** The next page, on its own once the end comes near, or on a click. */
function More({ busy, onMore }: { busy: boolean; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const more = useRef(onMore)
  useEffect(() => { more.current = onMore })
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(entries => { if (entries.at(-1)!.isIntersecting) more.current() },
      { root: ref.current!.closest("[data-slot=scroll-area-viewport]"), rootMargin: "100% 0px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} className="grid justify-items-center py-2">{busy ? <Spinner /> : <Button variant="outline" size="sm" onClick={onMore}>Show more</Button>}</div>
}

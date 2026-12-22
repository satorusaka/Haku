import type { LabelledPick } from "@haku/contracts"
import { AlbumIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { useState } from "react"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { SearchField } from "@/components/haku/search-field"
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerFooter, DrawerHeader, DrawerPanel, DrawerPopup, DrawerTitle } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import { columnLabel } from "@/features/integrations/integration-state"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { usePhotoCollections } from "./photo-data"
import { groupCollections, photoCount, pickOf, picksSummary, samePick, type Collection } from "./photos"

type Props = { integrationId: string; value: LabelledPick[]; onDone: (picks: LabelledPick[]) => void }

/** Ticks whole collections of a source, which stay live: a dialog, or a drawer on a phone. */
export function CollectionPicker({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const phone = useMediaQuery("(width < 768px)")
  // The body mounts with the popup, so every opening starts from what is saved.
  if (phone) return <Drawer open={open} onOpenChange={onOpenChange}>
    <DrawerPopup showBar showCloseButton className="h-[92dvh]"><Body {...props} phone onCancel={() => onOpenChange(false)} /></DrawerPopup>
  </Drawer>
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogPopup bottomStickOnMobile={false} className="h-[640px] max-w-[760px]"><Body {...props} onCancel={() => onOpenChange(false)} /></DialogPopup>
  </Dialog>
}

function Body({ integrationId, value, phone, onDone, onCancel }: Props & { phone?: boolean; onCancel: () => void }) {
  const [picks, setPicks] = useState(value)
  const [search, setSearch] = useState("")
  const { collections, isPending, isError, error, hasNextPage, refetch, fetchNextPage } = usePhotoCollections(integrationId)
  // Something picked that the source no longer lists, such as a hidden person, can still be unticked.
  const unlisted: Collection[] = isPending || isError || hasNextPage ? []
    : value.filter(pick => !collections.some(item => samePick(item, pick))).map(pick => ({ ...pick, label: pick.label!, group: "Not listed" }))
  const groups = groupCollections([...collections, ...unlisted], search)
  const toggle = (item: Collection) => setPicks(now => now.some(pick => samePick(pick, item)) ? now.filter(pick => !samePick(pick, item)) : [...now, pickOf(item)])

  const content = <div className="grid gap-5">
    <SearchField label="Search collections" value={search} onSearch={setSearch} />
    {isPending && <div role="status" aria-label="Loading collections" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="aspect-[4/3] rounded-lg" />)}
    </div>}
    {groups.map(({ group, items }) => <section key={group} aria-label={group} className="grid gap-2.5">
      <h3 className={columnLabel}>{group}</h3>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        {items.map(item => <Card key={JSON.stringify([item.kind, item.id])} item={item} on={picks.some(pick => samePick(pick, item))} onToggle={() => toggle(item)} />)}
      </div>
    </section>)}
    {isError && <Alert variant="error"><AlertTitle>{problemMessage(error)}</AlertTitle>
      <AlertAction><Button variant="outline" size="sm" onClick={() => void (collections.length ? fetchNextPage() : refetch())}>Try again</Button></AlertAction>
    </Alert>}
    {!isPending && !isError && !hasNextPage && !groups.length && <p className="py-8 text-center text-sm text-haku-secondary">{search.trim() ? "No matches" : "No collections"}</p>}
  </div>
  const summary = <span aria-live="polite" className={cn("text-sm text-haku-secondary", phone ? "text-center" : "me-auto")}>{picksSummary(picks, collections)}</span>
  const done = <Button disabled={!picks.length} onClick={() => onDone(picks)}>Done</Button>

  if (phone) return <>
    <DrawerHeader className="pe-14"><DrawerTitle>Choose collections</DrawerTitle></DrawerHeader>
    <DrawerPanel>{content}</DrawerPanel>
    <DrawerFooter className="flex-col sm:flex-col">{summary}{done}</DrawerFooter>
  </>
  return <>
    <DialogHeader className="pe-14"><DialogTitle>Choose collections</DialogTitle></DialogHeader>
    <DialogPanel>{content}</DialogPanel>
    <DialogFooter className="sm:items-center">{summary}<Button variant="ghost" onClick={onCancel}>Cancel</Button>{done}</DialogFooter>
  </>
}

function Card({ item, on, onToggle }: { item: Collection; on: boolean; onToggle: () => void }) {
  const note = item.detail ?? (item.count === undefined ? undefined : photoCount(item.count))
  return <button type="button" role="checkbox" aria-checked={on} aria-label={item.label} onClick={onToggle}
    className="group grid cursor-pointer content-start gap-1.5 text-start outline-none">
    <span className={cn("relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-haku-raised ring-offset-2 ring-offset-popover group-focus-visible:ring-2 group-focus-visible:ring-ring",
      on && "ring-2 ring-foreground")}>
      <StudioIcon icon={AlbumIcon} size={22} className="text-haku-tertiary" />
      {item.thumbnail && <img alt="" src={item.thumbnail} loading="lazy" className="absolute inset-0 size-full object-cover" onError={event => { event.currentTarget.hidden = true }} />}
      <span aria-hidden className={cn("absolute end-1.5 top-1.5 grid size-6 place-items-center rounded-full border", on ? "border-white bg-white text-black" : "border-white/80 bg-black/25")}>
        {on && <StudioIcon icon={Tick02Icon} size={14} strokeWidth={3} />}
      </span>
    </span>
    <span className="min-w-0"><span className="block truncate text-sm">{item.label}</span>
      {note && <span className="block text-xs text-haku-secondary">{note}</span>}</span>
  </button>
}

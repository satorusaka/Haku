import { ArrowRight02Icon, Edit02Icon, HistoryIcon, Settings02Icon } from "@hugeicons/core-free-icons"
import { useRef } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { ButtonSkeleton, fainter, IconButtonSkeleton, Loading, nameWidth, TextSkeleton, times } from "@/components/haku/loading"
import { PageHeader } from "@/components/haku/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { allSpaces, DisplaysToolbar } from "@/routes/displays-toolbar"
import { useIsOwner } from "@/session/session"
import { DisplaySection, factLabel } from "../displays/display-section"
import { GridSkeleton } from "./grid"

const nothing = () => {}

export function DisplaysSkeleton() {
  const create = useRef<HTMLButtonElement>(null)
  return <div className="flex min-h-full flex-col">
    <div inert><PageHeader title="Displays"><DisplaysToolbar space={allSpaces} setSpace={nothing} search="" setSearch={nothing} isOwner={useIsOwner()}
      options={[{ value: allSpaces, label: allSpaces }]} create={create} openCreate={nothing} createDisabled refreshing /></PageHeader></div>
    <DisplayGridSkeleton />
  </div>
}

export function DisplayGridSkeleton() {
  return <GridSkeleton label="displays" facts={["Space", "Screen", "Published"]} factClassName="truncate">
    {index => <>
      <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
        <div className="min-w-0 flex-1"><TextSkeleton line="text-sm leading-5" className={nameWidth(index)} /><TextSkeleton line="text-xs leading-4" className="w-16" /></div>
        <div className="flex gap-1.5"><IconButtonSkeleton className="max-sm:hidden" /><IconButtonSkeleton /></div>
      </div>
      <div className="grid h-64 place-items-center px-4 sm:px-6"><Skeleton className="aspect-[5/3] w-[min(100%,calc(13rem*5/3+14px))] rounded-xl" /></div>
    </>}
  </GridSkeleton>
}

/** A display's page, under its name when the list it was opened from knows it. */
export function DisplaySkeleton({ title }: { title?: string }) {
  const owner = useIsOwner()
  return <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="grid min-w-0 gap-2">
        <h1 className="text-2xl leading-8 font-normal wrap-anywhere">{title ?? <TextSkeleton className="w-44" />}</h1>
        <TextSkeleton line="text-sm" className="w-64" />
      </div>
      <div inert className="flex shrink-0 flex-wrap gap-2">
        <Button variant="outline"><StudioIcon icon={Settings02Icon} />Settings</Button>
        <Button variant="jade"><StudioIcon icon={Edit02Icon} />Open editor</Button>
        {owner && <IconButtonSkeleton />}
      </div>
    </div>
    <Loading label="display" className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 gap-5">
        {owner && <DisplaySection title="Now showing" aside={<TextSkeleton line="text-xs" />}><div className="grid justify-items-center gap-6 px-4 pt-7 pb-4">
          {/* The bezel is drawn outside the screen. */}
          <div className="relative aspect-[5/3] w-[min(100%-20px,40rem)]"><Skeleton className="absolute -inset-2.5 rounded-2xl" /></div>
          <PageStripSkeleton ratio={5 / 3} />
        </div></DisplaySection>}
        <DisplaySection title="Publication" aside={<Button variant="ghost" size="xs" className="text-haku-secondary"><StudioIcon icon={HistoryIcon} />History</Button>}>
          <div className="grid sm:grid-cols-2">
            <div className="grid content-start gap-1 border-b border-haku-divider-subtle px-4 py-3.5 sm:border-e sm:border-b-0">
              <span className={factLabel}>{owner ? "On the screen" : "Published"}</span><TextSkeleton line="text-sm" className="w-40" />
              {owner && <TextSkeleton line="text-xs" className="w-32" />}
            </div>
            <div className="grid content-center gap-1 px-4 py-3.5"><span className={factLabel}>Draft</span><TextSkeleton line="text-sm" className="w-40" /></div>
          </div>
        </DisplaySection>
      </div>
      {owner && <div className="grid min-w-0 gap-5">
        <DisplaySection title="Screen"><ScreenRows /></DisplaySection>
        <DisplaySection title="Activity" aside={<Button variant="ghost" size="xs" className="text-haku-secondary">See all<StudioIcon icon={ArrowRight02Icon} /></Button>}><ActivityRows /></DisplaySection>
      </div>}
    </Loading>
  </div>
}

/** Small pages of about the same area whatever the screen's shape: two or more across on a phone, three when portrait. */
export const pageWidth = (ratio: number) => `min(${(11.5 * Math.sqrt(ratio / 1.6)).toFixed(2)}rem, ${ratio < 1 ? "(100% - 0.5rem) / 3" : "(100% - 0.25rem) / 2"})`

export function PageStripSkeleton({ ratio, count = 3 }: { ratio: number; count?: number }) {
  return <div className="flex w-full flex-wrap justify-center gap-1">{times(count, index => <div key={index} className="grid gap-1.5 p-1.5" style={{ width: pageWidth(ratio) }}>
    <div className="border border-transparent"><Skeleton className="rounded-md" style={{ aspectRatio: ratio }} /></div><TextSkeleton line="px-0.5 text-xs" className="w-14" />
  </div>)}</div>
}

/** The screen that's paired: what it is, its facts, the kiosk address and its buttons. */
export function ScreenRows() {
  return <>
    <div className="flex items-center gap-3 px-4 py-3.5">
      <Skeleton className="size-10 shrink-0 rounded-lg" />
      <div className="grid gap-0.5"><TextSkeleton line="text-sm" className="w-32" /><TextSkeleton line="font-mono text-[11px]" className="w-44" /></div>
    </div>
    <dl className="m-0 border-t border-haku-divider-subtle">
      {["Screen", "Appearance", "Brightness", "App version"].map(label => <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 border-b border-haku-divider-subtle px-4 py-2.5 last:border-b-0">
        <dt className="text-xs text-haku-secondary">{label}</dt><dd className="m-0 text-[13px]"><TextSkeleton /></dd>
      </div>)}
    </dl>
    <div className="grid gap-2 border-t border-haku-divider-subtle px-4 py-3">
      <span className="text-xs text-haku-secondary">Kiosk address, the same for every screen</span><Skeleton className="h-9 rounded-lg sm:h-8" />
    </div>
    <div className="flex flex-wrap gap-2 border-t border-haku-divider-subtle px-4 py-3">{["w-40 sm:w-32", "w-24 sm:w-20", "w-24 sm:w-20"].map((width, index) => <ButtonSkeleton key={index} className={cn("h-8 sm:h-7", width)} />)}</div>
  </>
}

export function ActivityRows() {
  return <div className="grid gap-3 p-4 text-xs">{times(6, index => <div key={index} className={cn("flex items-center gap-2.5")} style={fainter(index, 6)}>
    <span className="size-1.5 shrink-0 rounded-full bg-haku-divider" /><TextSkeleton line="min-w-0 flex-1" className={nameWidth(index)} /><TextSkeleton className="w-14" />
  </div>)}</div>
}

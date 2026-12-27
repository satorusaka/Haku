import { Add01Icon, GithubIcon, ReloadIcon, UserGroupIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { dotted, DottedGap } from "@/components/haku/dotted"
import { StudioIcon } from "@/components/haku/icon"
import { ButtonSkeleton, fainter, IconButtonSkeleton, Loading, nameWidth, TableSkeleton, TextSkeleton, times } from "@/components/haku/loading"
import { PageHeader } from "@/components/haku/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import mark from "@/shell/haku-mark.svg"
import { DiscoverToolbar, savedView, type View } from "../extensions/discover-toolbar"
import { GridSkeleton } from "./grid"
import { IconAndLines, PreviewSkeleton, TwoLines } from "./integrations"

const nothing = () => {}
const inset = "px-4 sm:px-6 lg:px-10"
const first = "ps-4 sm:ps-6 lg:ps-10", last = "pe-4 sm:pe-6 lg:pe-10"

export function DiscoverSkeleton() {
  return <div className="flex min-h-full flex-col">
    <div inert><PageHeader title="Discover"><DiscoverToolbar search="" onSearch={nothing} origin="all" onOrigin={nothing} community={false} view={savedView()} onView={nothing}
      refreshing={false} refreshDisabled onRefresh={nothing} addButton={<Button variant="outline"><StudioIcon icon={Add01Icon} />Add repository</Button>} /></PageHeader></div>
    <DiscoverListSkeleton view={savedView()} />
  </div>
}

export function DiscoverListSkeleton({ view }: { view: View }) {
  if (view === "grid") return <GridSkeleton label="extensions" facts={["Source", "Widgets", "Version"]} factsClassName="mt-4">
    {index => <>
      <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
        <Skeleton className="size-10 shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1"><TextSkeleton line="text-sm leading-5" className={nameWidth(index)} /><TextSkeleton line="text-xs leading-4" className="w-16" /></div>
      </div>
      <PreviewSkeleton /><TwoLines />
    </>}
  </GridSkeleton>
  if (view === "table") return <Loading label="extensions"><TableSkeleton fixed rowClassName="[&_td]:h-[4.5rem]" columns={[
    { label: "Name", className: first, cellClassName: first, cell: index => <IconAndLines index={index} /> },
    { label: "Source", className: "hidden w-36 sm:table-cell", cellClassName: "hidden sm:table-cell", cell: () => <TextSkeleton className="w-14" /> },
    { label: "Contents", className: "hidden w-52 lg:table-cell", cellClassName: "hidden lg:table-cell" },
    { label: "Version", className: "hidden w-24 md:table-cell", cellClassName: "hidden md:table-cell", cell: () => <TextSkeleton className="w-10" /> },
    { className: `w-28 sm:w-52 ${last}`, cellClassName: last, cell: () => <div className="flex justify-end"><ButtonSkeleton className="w-18" /></div> },
  ]} /></Loading>
  return <Loading label="extensions" className="border-t border-haku-divider-subtle">
    {times(4, index => <div key={index} data-skeleton-row className="grid border-b border-haku-divider-subtle md:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col border-haku-divider-subtle px-4 py-6 sm:px-6 md:border-e lg:ps-10" style={fainter(index, 4)}>
        <Skeleton className="size-14 rounded-[14px]" />
        <TextSkeleton line="mt-4 text-lg leading-6" className={nameWidth(index)} />
        <div className="mt-1 text-sm leading-5"><TextSkeleton className="w-full" /><TextSkeleton className="w-2/3" /></div>
        <TextSkeleton line="mt-3 text-xs" className="w-36" />
        <div className="mt-5 md:mt-auto md:pt-5"><ButtonSkeleton className="w-18" /></div>
      </div>
      <StripSkeleton className="h-56 md:h-72" />
    </div>)}
  </Loading>
}

/** Where an extension's widgets go by. */
export function StripSkeleton({ className }: { className?: string }) {
  return <div className={cn("flex items-center justify-center gap-7 overflow-hidden", dotted, className)}>
    <Skeleton className="size-36 shrink-0 rounded-3xl md:size-44" /><Skeleton className="h-36 w-72 shrink-0 rounded-3xl max-md:hidden md:h-44" /><Skeleton className="size-36 shrink-0 rounded-3xl max-lg:hidden md:size-44" />
  </div>
}

export const InstalledSkeleton = () => <><PageHeader title="Installed" /><InstalledTableSkeleton /></>

export function InstalledTableSkeleton() {
  return <Loading label="installed extensions"><TableSkeleton fixed rowClassName="[&_td]:h-[4.5rem]" columns={[
    { label: "Name", className: `sm:w-[34%] xl:w-[28%] ${first}`, cellClassName: first, cell: index => <IconAndLines index={index} /> },
    { label: "Version", className: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell", cell: () => <TextSkeleton className="w-10" /> },
    { label: "Contents", className: "hidden lg:table-cell xl:w-[18%]", cellClassName: "hidden lg:table-cell" },
    { label: "Used by", className: "hidden md:table-cell xl:w-[18%]", cellClassName: "hidden md:table-cell" },
    { label: "Memory", className: "hidden xl:table-cell", cellClassName: "hidden xl:table-cell", cell: () => <TextSkeleton className="w-10" /> },
    { className: `w-20 sm:w-48 ${last}`, cellClassName: last, cell: () => <div className="flex justify-end"><IconButtonSkeleton /></div> },
  ]} /></Loading>
}

export const LastCheckSkeleton = () => <TextSkeleton line="self-center text-sm" className="w-42" />

export function UpdatesSkeleton() {
  return <>
    <div inert><PageHeader title="Updates" actions={<><LastCheckSkeleton /><Button variant="outline" disabled><StudioIcon icon={ReloadIcon} />Check now</Button></>} /></div>
    <UpdateBlocksSkeleton />
  </>
}

const head = cn("flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle bg-haku-raised py-5", inset)

export function UpdateBlocksSkeleton() {
  return <Loading label="updates" className="border-t border-haku-divider-subtle pb-10">
    <div className={head}>
      <Skeleton className="size-11 shrink-0 rounded-[11px]" />
      <div className="min-w-0 flex-1 basis-48"><TextSkeleton line="text-lg leading-6" className="w-40" /><TextSkeleton line="mt-0.5 text-sm" className="w-28" /></div>
      <ButtonSkeleton />
    </div>
    <div className={inset}><VersionLinesSkeleton /></div>
    <DottedGap />
  </Loading>
}

/** Release notes on their way: a version, then its notes. */
export const VersionLinesSkeleton = ({ versions = 2 }: { versions?: number }) => <div className="grid gap-5 py-5 text-sm">{times(versions, index => <div key={index} style={fainter(index, versions)}>
  <TextSkeleton className="w-20" /><div className="mt-2 grid gap-1.5"><TextSkeleton className="w-80" /><TextSkeleton className="w-64" /></div>
</div>)}</div>

export const SourcesSkeleton = () => <><PageHeader title="Sources" /><SourceBlocksSkeleton /></>

export function SourceBlocksSkeleton() {
  const block = (icon: ReactNode, title: string, detail: string, aside: ReactNode, rows = 3) => <>
    <div className={head}>
      <span className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-background">{icon}</span>
      <div className="min-w-0 flex-1 basis-48"><h2 className="text-lg leading-6 font-medium">{title}</h2><p className="mt-0.5 text-sm text-haku-secondary">{detail}</p></div>{aside}
    </div>
    {rows > 0 ? <div className={cn("pt-1 pb-2", inset)}>{times(rows, index => <div key={index} className="flex min-h-16 items-center gap-5 border-b border-haku-divider-subtle ps-1.5 text-sm last:border-b-0" style={fainter(index, rows)}>
      <Skeleton className="size-8 rounded-lg" /><TextSkeleton line="flex-1" className={nameWidth(index)} />
    </div>)}</div> : <TextSkeleton line={cn("py-5 text-sm", inset)} className="w-12" />}
    <DottedGap />
  </>
  return <Loading label="sources" className="border-t border-haku-divider-subtle">
    {block(<img src={mark} alt="" className="size-7" />, "Official catalog", "Made by Haku", <TextSkeleton line="text-sm" className="w-16" />)}
    {block(<StudioIcon icon={UserGroupIcon} size={22} />, "Community catalog", "Made by other people, checked automatically", <Skeleton className="h-4.5 w-7.5 rounded-full" />, 0)}
    {block(<StudioIcon icon={GithubIcon} size={22} />, "Your repositories", "Not checked by Haku", <ButtonSkeleton className="w-36" />)}
  </Loading>
}

/** An extension's page, under its name when the list it was opened from knows it. */
export function ExtensionSkeleton({ title }: { title?: string }) {
  return <div className="pb-10">
    <div className="grid border-b border-haku-divider-subtle lg:grid-cols-[26rem_minmax(0,1fr)]">
      <div className={cn("flex min-w-0 flex-col border-haku-divider-subtle py-6 lg:border-e lg:py-8", inset)}>
        <div className="flex items-center gap-4"><Skeleton className="size-16 shrink-0 rounded-2xl" /><div className="min-w-0">
          <h1 className="text-2xl leading-7 font-normal wrap-anywhere">{title ?? <TextSkeleton className="w-44" />}</h1><TextSkeleton line="mt-1 text-xs" className="w-20" />
        </div></div>
        <DescriptionSkeleton />
        <TextSkeleton line="mt-8 font-mono text-3xl leading-none lg:mt-auto lg:pt-8" className="w-28" />
        <div className="mt-5 flex gap-2"><ButtonSkeleton className="w-32" /></div>
      </div>
      <StripSkeleton className="h-64 border-haku-divider-subtle max-lg:order-first max-lg:border-b sm:h-80 lg:h-[22rem]" />
    </div>
    <div inert><Tabs value="overview" className="gap-0"><div className="border-b border-haku-divider-subtle px-4 sm:px-6 lg:px-[1.875rem]">
      <TabsList variant="underline"><TabsTab value="overview">Overview</TabsTab><TabsTab value="releases">Releases</TabsTab></TabsList>
    </div></Tabs></div>
    <ReleaseSkeleton />
  </div>
}

export const DescriptionSkeleton = () => <div className="mt-5 text-sm leading-5"><TextSkeleton className="w-full" /><TextSkeleton line="sm:max-lg:hidden" className="w-2/3" /></div>

/** What a release brings and what it can reach, with its facts beside them. */
export function ReleaseSkeleton() {
  return <Loading label="release" className="grid border-b border-haku-divider-subtle lg:grid-cols-[minmax(0,1fr)_22rem]">
    <div className="min-w-0 divide-y divide-haku-divider-subtle border-haku-divider-subtle lg:border-e *:px-4 *:py-7 sm:*:px-6 lg:*:ps-10">
      <div><div className="flex min-h-9 items-center"><h2 className="text-lg leading-6 font-medium">What’s new</h2></div>
        <div className="mt-3 grid gap-1.5 text-sm"><TextSkeleton className="w-80" /><TextSkeleton className="w-64" /><TextSkeleton className="w-72" /></div></div>
      <div><div className="flex min-h-9 items-center"><h2 className="text-lg leading-6 font-medium">Access</h2></div>
        <div className="mt-3 grid gap-2.5 text-sm"><TextSkeleton className="w-60" /><TextSkeleton className="w-52" /></div></div>
    </div>
    <div className="px-4 py-6 text-sm max-lg:border-t max-lg:border-haku-divider-subtle sm:px-6">
      <TextSkeleton line="mb-3" />
      <div className="grid gap-y-2.5">{times(6, index => <div key={index} className="grid grid-cols-[6.5rem_minmax(0,1fr)]"><TextSkeleton className="w-14" /><TextSkeleton className={nameWidth(index)} /></div>)}</div>
    </div>
  </Loading>
}

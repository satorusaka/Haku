import { Add01Icon, FilterIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import {
  BadgeSkeleton, ButtonSkeleton, fainter, IconButtonSkeleton, Loading, nameWidth, TableSkeleton, TextSkeleton, times,
} from "@/components/haku/loading"
import { PageHeader } from "@/components/haku/page-header"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { SearchField } from "@/components/haku/search-field"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs"
import { IntegrationToolbar } from "../integrations/integration-state"
import { SectionHeading, SideSection } from "../integrations/side-section"
import { GridSkeleton } from "./grid"

const nothing = () => {}
const first = "ps-4 sm:ps-6 lg:ps-10", last = "pe-4 sm:pe-6 lg:pe-10"

export function ConnectedSkeleton() {
  return <>
    <div inert><PageHeader title="Connected" actions={<Button variant="jade"><StudioIcon icon={Add01Icon} />Add integration</Button>}>
      <IntegrationToolbar label="Search integrations" search="" onSearch={nothing} refreshing onRefresh={nothing}
        filter={<Button variant="outline" size="icon"><StudioIcon icon={FilterIcon} aria-hidden /></Button>} />
    </PageHeader></div>
    <ConnectedTableSkeleton />
  </>
}

/** An icon with two lines beside it, as in the first column of Connected and Installed. */
export const IconAndLines = ({ index, phoneBadge }: { index: number; phoneBadge?: boolean }) => <div className={phoneBadge ? "flex items-center gap-3 py-2" : "flex items-center gap-3"}>
  <Skeleton className="size-10 shrink-0 rounded-[10px]" />
  <div><TextSkeleton className={nameWidth(index)} /><TextSkeleton line="text-xs" className="w-16" />{phoneBadge && <BadgeSkeleton className="mt-1.5 sm:hidden" />}</div>
</div>

export function ConnectedTableSkeleton() {
  return <Loading label="integrations"><TableSkeleton fixed rowClassName="[&_td]:h-[4.5rem]" columns={[
    { label: "Name", className: `sm:w-[27%] ${first}`, cellClassName: first, cell: index => <IconAndLines index={index} phoneBadge /> },
    { label: "Status", className: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell", cell: () => <BadgeSkeleton /> },
    { label: "Resources", className: "hidden md:table-cell xl:w-[20%]", cellClassName: "hidden md:table-cell", cell: () => <><TextSkeleton className="w-8" /><TextSkeleton line="text-xs" /></> },
    { label: "Used by", className: "hidden lg:table-cell", cellClassName: "hidden lg:table-cell" },
    { label: "Last contact", className: "hidden xl:table-cell", cellClassName: "hidden xl:table-cell" },
    { className: `w-20 sm:w-48 ${last}`, cellClassName: last, cell: () => <div className="flex justify-end"><IconButtonSkeleton /></div> },
  ]} /></Loading>
}

export function AddIntegrationSkeleton() {
  return <>
    <div inert><PageHeader title="Add integration"><div className="mt-4 flex flex-wrap items-center gap-2">
      <SearchField label="Search integrations" value="" onSearch={nothing} className="w-full md:w-80" />
      <ChoiceSegments aria-label="Show" value="all" onChange={nothing} options={[{ value: "all", label: "All" }, { value: "ready", label: "Ready" }, { value: "install", label: "Needs install" }]} />
    </div></PageHeader></div>
    <OffersSkeleton />
  </>
}

export function OffersSkeleton() {
  return <GridSkeleton label="integrations" facts={["Brings in", "Asks for", "Widgets"]} factClassName="truncate" factsClassName="mt-4">
    {index => <>
      <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
        <Skeleton className="size-10 shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1"><TextSkeleton line="text-sm leading-5" className={nameWidth(index)} /><BadgeSkeleton className="mt-1" /></div>
        <ButtonSkeleton className="w-20" />
      </div>
      <PreviewSkeleton />
      <TwoLines />
    </>}
  </GridSkeleton>
}

/** Where a cell shows a widget. */
export const PreviewSkeleton = () => <div className="grid h-60 place-items-center px-4"><Skeleton className="size-44 rounded-3xl" /></div>
export const TwoLines = () => <div className="mt-auto px-4 text-sm leading-5 sm:px-6"><TextSkeleton className="w-full" /><TextSkeleton className="w-2/3" /></div>

/** An integration's page, under its name when the list it was opened from knows it. */
export function IntegrationSkeleton({ title }: { title?: string }) {
  return <div className="pb-10">
    <div className="border-b border-haku-divider-subtle px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <ParentCrumb to="/integrations" label="Connected" className="lg:hidden" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
          <Skeleton className="size-16 shrink-0 rounded-2xl" />
          <div className="min-w-0">
            <h1 className="text-2xl leading-7 font-normal wrap-anywhere">{title ?? <TextSkeleton className="w-44" />}</h1>
            <div className="mt-2 flex gap-1.5"><BadgeSkeleton /><BadgeSkeleton /></div>
          </div>
        </div>
        <div className="flex gap-2"><ButtonSkeleton /><IconButtonSkeleton /></div>
      </div>
    </div>
    <div inert><Tabs value="overview" className="gap-0"><div className="border-b border-haku-divider-subtle px-4 sm:px-6 lg:px-[1.875rem]">
      <TabsList variant="underline"><TabsTab value="overview">Overview</TabsTab><TabsTab value="resources">Resources</TabsTab></TabsList>
    </div></Tabs></div>
    <Loading label="integration" className="grid border-b border-haku-divider-subtle lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 divide-y divide-haku-divider-subtle border-haku-divider-subtle lg:border-e">
        <div><div className="px-4 pt-7 pb-4 sm:px-6 lg:px-10"><SectionHeading title="Resources" /></div><KindGridSkeleton /></div>
        <div className="px-4 py-7 sm:px-6 lg:px-10"><SectionHeading title="Used on" /><UsedOnSkeleton /></div>
      </div>
      <div className="border-haku-divider-subtle max-lg:border-t">
        <SideSection title="Connection"><div className="grid gap-2.5 text-sm">{["w-44", "w-32", "w-20"].map(width => <div key={width} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3"><TextSkeleton className="w-16" /><TextSkeleton className={width} /></div>)}</div></SideSection>
        <SideSection title="Device control"><TextSkeleton line="text-sm" className="w-40" /></SideSection>
      </div>
    </Loading>
  </div>
}

/** The kinds of resource an integration brings, three across. */
export const KindGridSkeleton = () => <div className="grid overflow-hidden border-t border-haku-divider-subtle sm:grid-cols-3">
  {times(6, index => <div key={index} className="group -mb-px max-sm:nth-[n+5]:hidden border-b border-haku-divider-subtle sm:not-nth-[3n]:border-e"><div className="flex h-14 items-center gap-3 px-4 text-sm sm:px-6 lg:sm:group-nth-[3n+1]:ps-10">
    <Skeleton className="size-5" /><TextSkeleton line="flex-1" className="w-20" /><TextSkeleton className="w-6" />
  </div></div>)}
</div>
export const UsedOnSkeleton = () => <div className="mt-1 divide-y divide-haku-divider-subtle text-sm">{times(2, index => <div key={index} className="flex min-h-13 items-center">
  <TextSkeleton line="flex-1" className={nameWidth(index)} /><TextSkeleton className="w-16" />
</div>)}</div>

export function ResourcesSkeleton() {
  return <Loading label="resources"><TableSkeleton rows={8} columns={[
    { label: "Name", className: `sm:w-1/2 ${first}`, cellClassName: first, cell: index => <TextSkeleton className={nameWidth(index)} /> },
    { label: "Used by", className: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell" },
    { label: "Status", className: "hidden md:table-cell", cellClassName: "hidden md:table-cell", cell: () => <BadgeSkeleton /> },
    { label: "Enabled", className: `text-end ${last}`, cellClassName: last, cell: () => <div className="flex justify-end"><Skeleton className="h-5 w-8 rounded-full" /></div> },
  ]} /></Loading>
}

/** A page of settings with the group's name beside its rows. */
export function SettingRowsSkeleton() {
  return <Loading label="settings" className="grid border-b border-haku-divider-subtle lg:grid-cols-[26rem_minmax(0,1fr)]">
    <div className="border-haku-divider-subtle px-4 pt-6 sm:px-6 lg:border-e lg:px-10 lg:py-6"><TextSkeleton line="text-sm" className="w-32" /></div>
    <div className="divide-y divide-haku-divider-subtle text-sm">{times(3, index => <div key={index} className="flex min-h-14 items-center gap-3 px-4 sm:px-6 lg:pe-10" style={fainter(index, 3)}>
      <Skeleton className="size-[18px]" /><TextSkeleton line="flex-1" className={nameWidth(index)} /><TextSkeleton />
    </div>)}</div>
  </Loading>
}

/** Replacing an integration: what stands in for each resource, with the choice beside it. */
export function ReplaceSkeleton({ title }: { title?: string }) {
  return <>
    <header className="px-4 pt-4 pb-6 sm:px-6 lg:px-10 lg:pt-7">
      <ParentCrumb to="/integrations" label="Connected" className="lg:hidden" />
      <h1 className="text-2xl leading-8 font-normal wrap-anywhere">{title ? `Replace ${title}` : "Replace"}</h1>
      <TextSkeleton line="mt-2 text-sm" className="w-44" />
    </header>
    <ReplaceBody />
  </>
}

export function ReplaceBody() {
  return <Loading label="what uses it" className="grid gap-6 px-4 pb-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:px-10">
    <div className="lg:col-start-2 lg:row-start-1"><TextSkeleton line="text-xs" /><Skeleton className="mt-2 h-11 rounded-xl" /></div>
    <div className="text-sm"><TextSkeleton line="text-xs" /><div className="mt-2 divide-y divide-haku-divider-subtle rounded-xl border border-haku-divider-subtle">
      {times(5, index => <div key={index} className="flex min-h-14 items-center px-4" style={fainter(index, 5)}><TextSkeleton line="flex-1" className={nameWidth(index)} /><Skeleton className="h-7 w-40 rounded-lg" /></div>)}
    </div></div>
  </Loading>
}

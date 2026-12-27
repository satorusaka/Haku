import { Add01Icon, UserAdd02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { StudioIcon } from "@/components/haku/icon"
import {
  BadgeSkeleton, CardListSkeleton, fainter, IconButtonSkeleton, Loading, nameWidth, TableSkeleton, TextSkeleton, times, type SkeletonColumn,
} from "@/components/haku/loading"
import { PageHeader } from "@/components/haku/page-header"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { SearchToolbar } from "@/components/haku/search-toolbar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs"
import { useIsOwner } from "@/session/session"

const first = "ps-6 lg:ps-10", last = "pe-6 text-end lg:pe-10"
const name = (index: number) => <TextSkeleton className={nameWidth(index)} />
const menu = () => <div className="flex justify-end"><IconButtonSkeleton /></div>

function Toolbar({ search, action }: { search: string; action?: ReactNode }) {
  return <SearchToolbar searchLabel={`Search ${search}`} refreshLabel={`Refresh ${search}`} sortLabel="Sort" search="" onSearch={() => {}} isRefreshing onRefresh={() => {}}
    sort="ascending" onSort={() => {}} action={action} />
}

export function SpacesSkeleton() {
  return <>
    <div inert><PageHeader title="Spaces"><Toolbar search="Spaces" action={useIsOwner() && <Button variant="jade" className="ms-auto"><StudioIcon icon={Add01Icon} aria-hidden />New Space</Button>} /></PageHeader></div>
    <SpacesTableSkeleton />
  </>
}

export function SpacesTableSkeleton() {
  const owner = useIsOwner()
  return <Loading label="Spaces">
    <TableSkeleton fixed className="hidden md:block" columns={[
      { label: "Space", sorts: true, className: first, cellClassName: first, cell: name },
      { label: "Displays", className: "w-[14%]" },
      ...owner ? [{ label: "Members", className: "w-[23%] lg:w-[16%]" }] : [],
      { label: "Status", className: "w-[14%]", cell: () => <BadgeSkeleton /> },
      ...owner ? [{ className: "w-[72px] pe-6 text-end lg:w-[80px] lg:pe-10", cellClassName: last, cell: menu }] : [],
    ]} />
    <CardListSkeleton />
  </Loading>
}

/** A Space's displays or members. */
export function RosterSkeleton({ label, primaryLabel, columns, actions = true }: {
  label: string; primaryLabel: string; columns: { label: string; width: string }[]; actions?: boolean
}) {
  return <Loading label={label.toLowerCase()}>
    <TableSkeleton fixed className="hidden md:block" columns={[
      { label: primaryLabel, sorts: true, className: first, cellClassName: first, cell: name },
      ...columns.map(({ label, width }): SkeletonColumn => ({ label, className: width })),
      { label: "Status", className: "w-[16%] lg:w-[12%]", cell: () => <BadgeSkeleton /> },
      ...actions ? [{ className: "w-16 lg:w-20", cellClassName: last, cell: menu }] : [],
    ]} />
    <CardListSkeleton />
  </Loading>
}

export function SpaceSkeleton({ title }: { title?: string }) {
  const owner = useIsOwner()
  return <>
    <header className="px-4 pt-4 pb-4 sm:px-6 lg:px-10 lg:pt-7">
      <ParentCrumb to="/spaces" label="Spaces" className="lg:hidden" />
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 flex-1 text-2xl leading-8 font-normal wrap-anywhere">{title ?? <TextSkeleton className="w-44" />}</h1>
        {owner && <IconButtonSkeleton />}
      </div>
    </header>
    <div inert>
      <Tabs value="displays" className="gap-0"><div className="mx-4 border-b border-haku-divider-subtle sm:mx-6 lg:mx-10">
        <TabsList variant="underline" size="sm" className="max-w-full justify-start overflow-x-auto overflow-y-hidden">
          <TabsTab value="displays" className="text-xs sm:text-sm">Displays<span className="invisible"> · 0</span></TabsTab>
          {owner && <TabsTab value="members" className="text-xs sm:text-sm">Members</TabsTab>}
        </TabsList>
      </div></Tabs>
      {/* The space a tab's panel keeps above its content. */}
      <div className="px-4 pb-4 sm:px-6 sm:pb-6 lg:px-10"><Toolbar search="displays" action={owner && <Button variant="jade" className="ms-auto"><StudioIcon icon={Add01Icon} aria-hidden />Add display</Button>} /></div>
    </div>
    <RosterSkeleton label="Displays" primaryLabel="Display" columns={[
      { label: "Profile", width: "w-[19%] lg:w-[15%]" }, { label: "Published", width: "w-[17%] lg:w-[14%]" }, { label: "Controls", width: "w-[14%] lg:w-[13%]" },
    ]} />
  </>
}

export function PeopleSkeleton() {
  return <>
    <div inert><PageHeader title="People"><Toolbar search="people" action={<Button variant="jade" className="ms-auto"><StudioIcon icon={UserAdd02Icon} aria-hidden />Invite Editor</Button>} /></PageHeader></div>
    <PeopleTableSkeleton />
  </>
}

export function PeopleTableSkeleton() {
  return <Loading label="people">
    <TableSkeleton fixed className="hidden md:block" columns={[
      { label: "Name", sorts: true, className: "w-[27%] ps-6 lg:w-[40%] lg:ps-10", cellClassName: first,
        cell: index => <div className="flex items-center gap-3"><Skeleton className="size-8 shrink-0 rounded-full" />{name(index)}</div> },
      { label: "Role", className: "w-[12%]" },
      { label: "Spaces", className: "w-[24%] lg:w-[17%]" },
      { label: "Sign-in", className: "w-[15%] lg:w-[12%]" },
      { label: "Status", className: "w-[13%] lg:w-[11%]", cell: () => <BadgeSkeleton /> },
      { className: last, cellClassName: last, cell: menu },
    ]} />
    <CardListSkeleton avatar note lineClassName="ps-11" />
  </Loading>
}

export function ActivitySkeleton() {
  return <>
    <div inert><PageHeader title="Activity" description="Last 30 days">
      <div className="mt-4"><Button variant="outline" loading><StudioIcon icon={ReloadIcon} aria-hidden />Refresh activity</Button></div>
    </PageHeader></div>
    <ActivityListSkeleton />
  </>
}

export function ActivityListSkeleton() {
  return <Loading label="activity" className="divide-y border-y border-haku-divider-subtle">
    {times(10, index => <div key={index} data-skeleton-row className="px-4 py-2 sm:px-6 lg:px-10"><div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={fainter(index, 10)}>
      <TextSkeleton line="min-w-32 flex-1" className={nameWidth(index)} /><TextSkeleton line="text-xs" className="w-20" /><TextSkeleton line="text-xs" className="w-28" />
      <span className="size-4" />
    </div></div>)}
  </Loading>
}

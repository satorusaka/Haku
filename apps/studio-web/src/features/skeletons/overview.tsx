import { fainter, Loading, nameWidth, TextSkeleton, times } from "@/components/haku/loading"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsOwner } from "@/session/session"
import { Band } from "../overview/band"
import { OverviewHeader } from "../overview/overview-header"
import { activityKeys, activityLabels, Dot, outcomes, resources, series } from "../overview/series"

export function OverviewSkeleton() {
  return <div className="flex min-h-full flex-col">
    <div inert><OverviewHeader owner={useIsOwner()} range="7d" onRange={() => {}} /></div>
    <div className="flex flex-1 flex-col border-t border-haku-divider-subtle"><OverviewBands /></div>
  </div>
}

export function OverviewBands() {
  const owner = useIsOwner()
  return <Loading label="overview" className="flex flex-1 flex-col">
    {owner ? <><DisplaysBand /><HistoryBands /></>
      : <Band title="Displays" loading><div className="divide-y divide-haku-divider-subtle max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle">
        {times(5, index => <div key={index} className="px-4 py-3 sm:px-6"><div style={fainter(index, 5)}>
          <TextSkeleton line="text-sm" className={nameWidth(index)} /><TextSkeleton line="text-xs" />
        </div></div>)}
      </div></Band>}
    <div className="w-60 flex-1 border-e border-haku-divider-subtle max-md:hidden" />
  </Loading>
}

function DisplaysBand() {
  return <Band title="Displays" loading>
    <div className="flex gap-6 overflow-hidden px-4 py-6 sm:gap-10 sm:px-6">
      {times(4, index => <div key={index} className="w-[min(calc(13rem*5/3+14px),76vw)] shrink-0" style={fainter(index, 4)}>
        <Skeleton className="h-[calc(13rem+14px)] rounded-xl" />
        <TextSkeleton line="mt-3 text-sm leading-5" className={nameWidth(index)} /><TextSkeleton line="text-xs leading-4" className="w-16" />
      </div>)}
    </div>
  </Band>
}

/** The bands that wait for the Overview's history. */
export function HistoryBands() {
  return <>
    <Band title="Integrations" loading>
      <dl className="grid grid-cols-3 divide-x divide-haku-divider-subtle border-b border-haku-divider-subtle max-md:border-t">
        {resources.map(({ label, color }) => <div key={label} className="min-w-0 px-4 py-3 sm:px-6">
          <dt className="flex items-center gap-2 font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase"><Dot color={color} />{label}</dt>
          <dd className="mt-1 text-sm"><TextSkeleton className="w-8" /></dd>
        </div>)}
      </dl>
      <div className="px-4 py-4 sm:px-6 lg:pe-10"><Skeleton className="h-48 rounded-lg" /></div>
    </Band>
    <Band title="Commands" loading trend={false} className="px-4 py-4 sm:px-6 md:py-6 lg:pe-10">
      <Skeleton className="h-3 rounded-full" />
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {outcomes.map(outcome => <div key={outcome.key}>
          <dt className="flex items-center gap-2 text-xs text-haku-secondary"><Dot color={outcome.color} />{outcome.label}</dt>
          <dd className="font-mono text-sm"><TextSkeleton className="w-6" /></dd>
        </div>)}
      </dl>
    </Band>
    <Band title="Changes" loading trend={false} className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 border-haku-divider-subtle p-4 max-lg:border-b sm:p-6 lg:border-e">
        <Skeleton className="h-44 rounded-lg" />
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-haku-secondary">
          {activityKeys.map(key => <li key={key} className="flex items-center gap-1.5"><Dot color={series[key]} />{activityLabels[key]}</li>)}
        </ul>
      </div>
      <div className="min-w-0 p-4 sm:p-6 lg:pe-10"><h2 className="text-sm font-medium">Recent activity</h2><RecentRows /></div>
    </Band>
  </>
}

export function RecentRows() {
  return <div className="mt-1 grid">{times(5, index => <div key={index} className="flex min-h-9 items-center gap-3 text-sm">
    <span className="size-1.5 shrink-0 rounded-full bg-haku-divider" /><TextSkeleton line="min-w-0 flex-1" className={nameWidth(index)} /><TextSkeleton line="text-xs" className="w-10" />
  </div>)}</div>
}

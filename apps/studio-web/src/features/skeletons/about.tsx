import { Loading, TextSkeleton, times } from "@/components/haku/loading"
import { dotted } from "@/components/haku/dotted"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useIsOwner } from "@/session/session"
import { Band } from "../overview/band"

const line = "border-haku-divider-subtle"

export function AboutSkeleton() {
  return <>
    <div className={cn("grid border-b md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)]", line)}>
      <div className={cn("flex min-w-0 flex-col px-4 py-8 sm:px-6 md:border-e lg:px-10 lg:py-10", line)}>
        <h1 className="text-2xl leading-8 font-normal">Haku</h1>
        <p className="mt-1 text-sm text-haku-secondary">Smart displays you host yourself.</p>
        <div className="mt-10 mb-3 md:mt-auto"><VersionSkeleton /></div>
        <TextSkeleton line="min-h-5 text-sm" /><Skeleton className="mt-6 h-9 w-32 rounded-lg sm:h-8" />
      </div>
      <div className={cn("h-64 max-md:order-first md:h-[26rem]", dotted)} />
    </div>
    <Loading label="release notes"><Band title="What’s new" loading="detail"><NotesSkeleton /></Band><ServerSkeleton /></Loading>
  </>
}

export const VersionSkeleton = () => <Skeleton className="h-12 w-40 rounded-lg" />

export const NotesSkeleton = () => <div className="flex h-full flex-col divide-y divide-haku-divider-subtle max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle">
  {times(4, index => <div key={index} className="flex min-h-11 items-center px-4 py-3 text-sm sm:px-6"><TextSkeleton className={["w-56", "w-44", "w-52", "w-32"][index]} /></div>)}
</div>

/** This server's facts, which only the Owner sees. */
export function ServerSkeleton() {
  if (!useIsOwner()) return null
  return <Band title="Server"><dl className="grid grid-cols-2 overflow-hidden max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle xl:grid-cols-3">
    {["Address", "Running since", "Built", "Database", "Runs on", "Commit"].map(label => <div key={label} className={cn("-mr-px -mb-px min-w-0 border-r border-b px-4 py-4 sm:px-6", line)}>
      <dt className="truncate font-mono text-xs tracking-[0.1em] text-haku-secondary uppercase">{label}</dt><dd className="mt-1.5 text-sm"><TextSkeleton line={label === "Database" ? "max-sm:h-[2lh]" : undefined} /></dd>
    </div>)}
  </dl></Band>
}

import type { ReactNode } from "react"
import { fainter, Loading, TextSkeleton, times } from "@/components/haku/loading"
import { cn } from "@/lib/utils"

const columns = "grid sm:grid-cols-2 xl:grid-cols-3", ruled = "border-e border-haku-divider-subtle"

/** The ruled grid of Displays, Discover and Add integration on its way: `children` draws a cell above its facts. */
export function GridSkeleton({ label, facts, factClassName, factsClassName, children }: {
  label: string; facts: string[]; factClassName?: string; factsClassName?: string; children: (index: number) => ReactNode
}) {
  return <Loading label={label} className="flex flex-1 flex-col overflow-x-clip border-t border-haku-divider-subtle">
    <div className={cn("-me-px", columns)}>
      {times(6, index => <div key={index} data-skeleton-row className={cn("flex min-w-0 flex-col border-b", ruled)}>
        <div className="contents *:opacity-(--faint)" style={{ "--faint": fainter(index, 6).opacity } as object}>
          {children(index)}
          <dl className={cn("mt-auto grid grid-cols-3 divide-x divide-haku-divider-subtle border-t border-haku-divider-subtle", factsClassName)}>
            {facts.map((fact, column) => <div key={fact} className={cn("min-w-0 px-4 py-3", !column && "sm:ps-6")}>
              <dt className={cn("font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase", factClassName)}>{fact}</dt>
              <dd><TextSkeleton line="text-xs leading-5" className="w-14" /></dd>
            </div>)}
          </dl>
        </div>
      </div>)}
    </div>
    <div className={cn("-me-px flex-1 max-sm:hidden", columns)}><div className={ruled} /><div className={ruled} /><div className={cn(ruled, "max-xl:hidden")} /></div>
  </Loading>
}

import type { V1OwnerOverview } from "@haku/contracts"
import { Add01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"
import { Link } from "react-router"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { TextSkeleton } from "@/components/haku/loading"
import { Button } from "@/components/ui/button"

export type Range = V1OwnerOverview["range"]
const ranges = (["24h", "7d", "30d"] as const).map(value => ({ value, label: value }))

export function OverviewHeader({ owner, summary, range, onRange }: {
  owner: boolean
  /** How many displays and Spaces; left out until it's known. */
  summary?: string
  range: Range
  onRange: (range: Range) => void
}) {
  return <header className="flex flex-wrap items-center gap-x-4 gap-y-4 px-4 pt-4 pb-4 sm:px-6 sm:pb-6 lg:px-10 lg:pt-7">
    <div className="me-auto min-w-0">
      <h1 className="text-2xl leading-8 font-normal">Overview</h1>
      <div className="mt-1 text-sm text-haku-secondary sm:mt-2">{summary ?? <TextSkeleton className="w-36" />}</div>
    </div>
    {/* On a phone the actions are icons beside the title, and the range takes its own row. */}
    {owner && <>
      <ChoiceSegments aria-label="Range" value={range} onChange={onRange} className="max-sm:order-last max-sm:w-full"
        itemClassName="text-haku-secondary hover:text-foreground max-sm:flex-1" options={ranges} />
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" className="max-sm:size-10 max-sm:p-0" render={<Link to="/people" />}>
          <StudioIcon icon={UserAdd01Icon} aria-hidden /><span className="max-sm:sr-only">Invite Editor</span></Button>
        <Button variant="jade" className="max-sm:size-10 max-sm:p-0" render={<Link to="/displays" />}>
          <StudioIcon icon={Add01Icon} aria-hidden /><span className="max-sm:sr-only">New display</span></Button>
      </div>
    </>}
  </header>
}

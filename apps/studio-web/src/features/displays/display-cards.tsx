import { PencilEdit02Icon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { Link } from "react-router"
import type { Display } from "@/api/client"
import { useDisplayLive } from "@/api/queries"
import { useWatchSpaceValues } from "@/api/studio-stream"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { isOnline } from "@/lib/display-profile"
import { cn } from "@/lib/utils"
import { DisplayRowActions } from "./display-row-actions"
import { PageMiniature } from "./page-miniature"
import { ago } from "./screen-labels"

const bezel = 7
const columns = "grid sm:grid-cols-2 xl:grid-cols-3"
const ruled = "border-e border-haku-divider-subtle"

/** Every display as a cell of a ruled grid that runs to the canvas edges: its Home page in a bezel, status and facts. */
export function DisplayCards({ displays, spaceNames, isOwner, onPair }: {
  displays: Display[]
  spaceNames: Map<string, string>
  isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void
}) {
  useWatchSpaceValues(displays.filter(display => isOwner && display.activeRevisionId).map(display => display.spaceId))
  const missing = (count: number) => (count - displays.length % count) % count
  // The last column's own line falls outside the canvas, so only the lines between cells show.
  return <div className="flex flex-1 flex-col overflow-x-clip border-t border-haku-divider-subtle">
    <ul aria-label="Displays" className={cn("-me-px", columns)}>
      {displays.map(display => <DisplayCard key={display.id} display={display} space={spaceNames.get(display.spaceId)} isOwner={isOwner} onPair={onPair} />)}
      {/* Empty cells finish the last row in either column count. */}
      {[0, 1].map(index => <li key={index} aria-hidden className={cn("hidden border-b", ruled, index < missing(2) && "sm:block",
        index < missing(3) ? "xl:block" : "xl:hidden")} />)}
    </ul>
    {/* The column lines carry on to the bottom of the canvas. */}
    <div aria-hidden className={cn("-me-px flex-1 max-sm:hidden", columns)}>
      <div className={ruled} /><div className={ruled} /><div className={cn(ruled, "max-xl:hidden")} />
    </div>
  </div>
}

function DisplayCard({ display, space, isOwner, onPair }: {
  display: Display
  space?: string
  isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void
}) {
  const { profile } = display
  return <li className={cn("relative isolate flex min-w-0 flex-col border-b transition-colors hover:bg-haku-raised", ruled)}>
    <div className="flex items-center gap-3 px-4 pt-4 sm:ps-6">
      <div className="min-w-0 flex-1">
        {/* The link covers the whole cell, over the preview; the buttons sit above it. */}
        <Link to={`/displays/${display.id}`} className="block truncate text-sm leading-5 outline-none after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{display.name}</Link>
        <DisplayStatus display={display} />
      </div>
      <div className="relative z-20 flex shrink-0 gap-1.5">
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" size="icon" className="max-sm:hidden" aria-label={`Edit ${display.name}`}
            render={<Link to={`/displays/${display.id}/editor`} />} />}><StudioIcon icon={PencilEdit02Icon} aria-hidden /></TooltipTrigger>
          <TooltipPopup>Open editor</TooltipPopup>
        </Tooltip>
        <DisplayRowActions display={display} isOwner={isOwner} onPair={onPair} />
      </div>
    </div>
    <div className="grid h-64 place-items-center px-4 sm:px-6"><DisplayPreview display={display} isOwner={isOwner} /></div>
    <dl className="mt-auto grid grid-cols-3 divide-x divide-haku-divider-subtle border-t border-haku-divider-subtle">
      <Fact label="Space" className="sm:ps-6">{space}</Fact>
      <Fact label="Screen">{profile ? `${profile.widthCssPx} × ${profile.heightCssPx}` : "—"}</Fact>
      <Fact label="Published">{!display.activeRevisionId ? "Never" : display.publishedAt ? publishedLabel(display.publishedAt) : "Yes"}</Fact>
    </dl>
  </li>
}

function publishedLabel(at: string) {
  const date = new Date(at)
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) })
}

function Fact({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={cn("min-w-0 px-4 py-3", className)}>
    <dt className="truncate font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase">{label}</dt>
    <dd className="truncate text-xs leading-5 tabular-nums">{children}</dd>
  </div>
}

export function DisplayStatus({ display }: { display: Display }) {
  const [tone, text] = !display.lastSeenAt ? ["bg-haku-tertiary", "Not paired"]
    : isOnline(display) ? ["bg-haku-positive", "Online"] : ["bg-warning", `Offline · ${ago(display.lastSeenAt)}`]
  return <p className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-haku-secondary">
    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone)} /><span className="truncate">{text}</span>
  </p>
}

/** The Home page with live values. An offline screen dims toward black inside its bezel. */
export function DisplayPreview({ display, isOwner }: { display: Display; isOwner: boolean }) {
  const live = useDisplayLive(display, isOwner)
  const { profile } = display
  const ratio = profile ? profile.widthCssPx / profile.heightCssPx : 5 / 3
  const offline = Boolean(display.lastSeenAt) && !isOnline(display)
  const snapshot = live.data?.snapshot
  return <DisplayBezel size={bezel} style={{ width: `min(100% - ${2 * bezel}px, 13rem * ${ratio})` }}>
    <div className="bg-[#0b0c0e]" style={{ aspectRatio: ratio }}>
      {snapshot ? <div className={cn(offline && "opacity-55 saturate-50")}><PageMiniature displayId={display.id} snapshot={snapshot} /></div>
        : <div className="grid size-full place-items-center p-2 text-center text-xs text-white/60">
          {!display.activeRevisionId ? "Not published yet" : !isOwner ? "Preview is Owner only" : live.isPending ? <Spinner /> : "Preview unavailable"}
        </div>}
    </div>
  </DisplayBezel>
}

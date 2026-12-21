// MOCK for design review: three directions for the Displays page as a grid (?grid=a|b|c). Not for merging.
import { Add01Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons"
import { useQuery } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { Link } from "react-router"
import { studioApi, type Display } from "@/api/client"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { isOnline } from "@/features/overview/dashboard"
import { cn } from "@/lib/utils"
import { DisplayRowActions } from "./display-row-actions"
import "@/features/editor/editor.css"
import { PageMiniature } from "./page-miniature"
import { ago } from "./screen-labels"

export type GridVariant = "a" | "b" | "c"
type Props = {
  variant: GridVariant; displays: Display[]; spaceNames: Map<string, string>; isOwner: boolean
  onPair: (display: Display, trigger: HTMLButtonElement | null) => void; onAdd: () => void
}
const mono = "font-mono text-[11px] leading-4 tracking-[0.1em] text-haku-tertiary uppercase"
const link = "block truncate rounded-sm text-sm leading-5 outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"

function aspect(display: Display) {
  const profile = display.profile
  return profile ? profile.widthCssPx / profile.heightCssPx : 5 / 3
}

function Status({ display }: { display: Display }) {
  const [tone, text] = !display.lastSeenAt ? ["bg-haku-tertiary", "Not paired"]
    : isOnline(display) ? ["bg-haku-positive", "Online"] : ["bg-warning", `Offline · ${ago(display.lastSeenAt)}`]
  return <span className="inline-flex min-w-0 items-center gap-1.5"><span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone)} /><span className="truncate">{text}</span></span>
}

function Preview({ display, className, style }: { display: Display; className?: string; style?: React.CSSProperties }) {
  const live = useQuery({
    queryKey: ["overview", "live", display.id, display.activeRevisionId], enabled: Boolean(display.activeRevisionId),
    queryFn: ({ signal }) => studioApi.ownerDisplayLive(display.id, signal),
  })
  const offline = Boolean(display.lastSeenAt) && !isOnline(display)
  return <div className={cn("overflow-hidden", className)} style={style}>
    {live.data?.snapshot ? <div className={cn(offline && "opacity-55 saturate-50")}><PageMiniature snapshot={live.data.snapshot} /></div>
      : <div className="grid place-items-center text-xs text-haku-tertiary" style={{ aspectRatio: aspect(display) }}>{display.activeRevisionId ? <Spinner /> : "Not published yet"}</div>}
  </div>
}

/** The editor's bezel, 7 px at every size. An offline screen dims toward black inside it, as a screen would. */
function Framed({ display }: { display: Display }) {
  return <div className="relative" style={{ "--editor-bezel": "7px", width: `min(100% - 14px, calc(var(--stage) * ${aspect(display)}))` } as React.CSSProperties}>
    <div aria-hidden className="editor-bezel" />
    <div className="editor-display-screen bg-[#0b0c0e] [&_.text-haku-tertiary]:text-white/60"><Preview display={display} /></div>
  </div>
}

function Actions({ display, isOwner, onPair, edit = true }: { display: Display; isOwner: boolean; onPair: Props["onPair"]; edit?: boolean }) {
  return <div className="relative z-10 flex shrink-0 gap-1.5">
    {edit && <Button variant="outline" size="icon" className="max-sm:hidden" aria-label={`Edit ${display.name}`} render={<Link to={`/displays/${display.id}/editor`} />}><StudioIcon icon={PencilEdit02Icon} /></Button>}
    <DisplayRowActions display={display} isOwner={isOwner} onPair={onPair} />
  </div>
}

/** Ruled to the canvas edges; empty cells carry the lines on, as in the sketch. */
function Ruled({ className, children, fill }: { className: string; children: ReactNode; fill: number }) {
  return <div className="flex-1 overflow-hidden border-t border-haku-divider-subtle">
    <ul aria-label="Displays" className={cn("-me-px grid [&>li]:border-e [&>li]:border-b [&>li]:border-haku-divider-subtle", className)}>
      {children}
      {Array.from({ length: fill }, (_, index) => <li key={index} aria-hidden className={cn((index > 0 || fill % 2 === 0) && "max-sm:hidden")} />)}
    </ul>
  </div>
}

const cell = "group relative min-w-0 transition-colors hover:bg-haku-raised"

/** A: the sketch. A framed screen in its true shape, centred, with its name under it. */
function A({ displays, spaceNames, ...rest }: Props) {
  return <Ruled fill={12 - displays.length} className="grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 sm:auto-rows-[19rem]">
    {displays.map(display => <li key={display.id} className={cn(cell, "flex flex-col [--stage:7rem] sm:[--stage:12rem]")}>
      <div className="grid flex-1 place-items-center p-4 sm:px-6 sm:pt-6 sm:pb-4">
        <Preview display={display} className={cn("rounded-lg ring-1 ring-haku-divider", !display.activeRevisionId && "border border-dashed border-haku-divider ring-0")}
          style={{ width: `min(100%, calc(var(--stage) * ${aspect(display)}))` }} />
      </div>
      <div className="flex items-center gap-2 px-4 pb-4 sm:ps-6">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-2"><Link to={`/displays/${display.id}`} className={link}>{display.name}</Link>
            <span className="shrink-0 text-xs text-haku-tertiary max-sm:hidden">{spaceNames.get(display.spaceId)}</span></div>
          <div className="flex min-w-0 gap-1.5 text-xs leading-4 text-haku-secondary"><Status display={display} /></div>
        </div>
        <Actions display={display} {...rest} />
      </div>
    </li>)}
  </Ruled>
}

/** B: the screens run to the lines. The cell is the screen, with a caption bar. */
function B({ displays, spaceNames, onAdd, ...rest }: Props) {
  return <Ruled fill={0} className="sm:grid-cols-2 xl:grid-cols-3">
    {displays.map(display => <li key={display.id} className={cn(cell, "flex flex-col")}>
      <div className="relative aspect-[8/5] overflow-hidden border-b border-haku-divider-subtle bg-haku-raised">
        {display.activeRevisionId ? <Preview display={display} /> : <div className="grid size-full place-items-center text-xs text-haku-tertiary">Not published yet</div>}
      </div>
      <div className="flex items-center gap-3 py-3 ps-4 pe-3 sm:ps-6">
        <div className="min-w-0 flex-1">
          <Link to={`/displays/${display.id}`} className={link}>{display.name}</Link>
          <div className="flex min-w-0 gap-3 text-xs leading-4 text-haku-secondary"><span className="shrink-0">{spaceNames.get(display.spaceId)}</span><Status display={display} /></div>
        </div>
        <Actions display={display} {...rest} />
      </div>
    </li>)}
    <li className="relative grid min-h-24 place-items-center transition-colors hover:bg-haku-raised">
      <button type="button" onClick={onAdd} className="flex items-center gap-2 text-sm text-haku-secondary outline-none after:absolute after:inset-0"><StudioIcon icon={Add01Icon} className="size-4" />Add display</button>
    </li>
  </Ruled>
}

/** C: a card of facts. Name on top, the screen, then the table's columns under it. */
function C({ displays, spaceNames, ...rest }: Props) {
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return <Ruled fill={6 - displays.length} className="sm:grid-cols-2 xl:grid-cols-3">
    {displays.map(display => <li key={display.id} className={cn(cell, "flex flex-col [--stage:13rem]")}>
      <div className="flex items-center gap-3 pt-4 ps-4 pe-4 sm:ps-6">
        <div className="min-w-0 flex-1">
          <Link to={`/displays/${display.id}`} className={link}>{display.name}</Link>
          <div className="text-xs leading-4 text-haku-secondary"><Status display={display} /></div>
        </div>
        <Actions display={display} {...rest} />
      </div>
      <div className="grid h-64 place-items-center px-4 sm:px-6"><Framed display={display} /></div>
      <dl className="mt-auto grid grid-cols-3 border-t border-haku-divider-subtle [&>div]:min-w-0 [&>div]:px-4 [&>div]:py-3 sm:[&>div:first-child]:ps-6 [&>div+div]:border-s [&>div+div]:border-haku-divider-subtle [&_dd]:truncate [&_dd]:text-xs [&_dd]:leading-5">
        <div><dt className={mono}>Space</dt><dd>{spaceNames.get(display.spaceId)}</dd></div>
        <div><dt className={mono}>Screen</dt><dd className="tabular-nums">{display.profile ? `${display.profile.widthCssPx} × ${display.profile.heightCssPx}` : "—"}</dd></div>
        <div><dt className={mono}>Published</dt><dd>{display.publishedAt ? day.format(new Date(display.publishedAt)) : "Never"}</dd></div>
      </dl>
    </li>)}
  </Ruled>
}

export function DisplayGridMock(props: Props) {
  return props.variant === "a" ? <A {...props} /> : props.variant === "b" ? <B {...props} /> : <C {...props} />
}

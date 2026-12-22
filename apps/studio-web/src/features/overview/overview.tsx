import { Add01Icon, UserAdd01Icon } from "@hugeicons/core-free-icons"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link, Navigate } from "react-router"
import { studioApi, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState, useFleet } from "@/api/queries"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { LiveShell } from "@/features/live-shell"
import { useSession } from "@/session/session"
import { isOnline } from "@/lib/display-profile"
import { StatusBadge } from "@/shell/status-badge"
import { Band } from "./band"
import { OwnerDashboard, type Range } from "./dashboard"

const ranges = (["24h", "7d", "30d"] as const).map(value => ({ value, label: value }))

function relative(timestamp: string) {
  const minutes = Math.round((Date.now() - Date.parse(timestamp)) / 60_000)
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
  if (Math.abs(minutes) < 60) return format.format(-minutes, "minute")
  if (Math.abs(minutes) < 48 * 60) return format.format(-Math.round(minutes / 60), "hour")
  return format.format(-Math.round(minutes / 1440), "day")
}

function displayMeta(display: Display, space: string | undefined) {
  return [space, !display.activeRevisionId ? "Not published" : isOnline(display) ? "Published"
    : display.lastSeenAt ? `last seen ${relative(display.lastSeenAt)}` : "Published, not paired"].filter(Boolean).join(" · ")
}

/**
 * Overview (Haku Flows X7, Z1): what needs attention, then displays, integrations, commands and changes, each a band
 * ruled to the canvas edges. Until guided setup is over, Owners go there instead. Editors see their Spaces' displays.
 */
export default function Overview() {
  const session = useSession()
  const owner = session.account.role === "owner"
  const setupOpen = useAuthState().data?.setupOpen
  const fleet = useFleet()
  const [range, setRange] = useState<Range>("7d")
  // Integrations are Owner-only; Editors never request them.
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: ({ signal }) => studioApi.integrations(signal), enabled: owner })
  const spaceNames = new Map(fleet.spaces.map(space => [space.id, space.name]))
  const displays = [...fleet.displays].sort((a, b) => a.name.localeCompare(b.name))
  const loading = fleet.pending || (owner && integrations.isPending)
  const summary = fleet.pending ? "" : `${displays.length} ${displays.length === 1 ? "display" : "displays"} in ${fleet.spaces.length} ${fleet.spaces.length === 1 ? "Space" : "Spaces"}`

  if (setupOpen) return <Navigate to="/setup" replace />

  return <LiveShell section="overview" title="Overview">
    <div className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-4 px-4 pt-4 pb-4 sm:px-6 sm:pb-6 lg:px-10 lg:pt-7">
        <div className="me-auto min-w-0">
          <h1 className="text-2xl leading-8 font-normal">Overview</h1>
          {summary && <p className="mt-1 text-sm text-haku-secondary sm:mt-2">{summary}</p>}
        </div>
        {/* On a phone the actions are icons beside the title, and the range takes its own row. */}
        {owner && <>
          <ChoiceSegments aria-label="Range" value={range} onChange={setRange} className="max-sm:order-last max-sm:w-full"
            itemClassName="text-haku-secondary hover:text-foreground max-sm:flex-1" options={ranges} />
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" className="max-sm:size-10 max-sm:p-0" render={<Link to="/people" />}>
              <StudioIcon icon={UserAdd01Icon} aria-hidden /><span className="max-sm:sr-only">Invite Editor</span></Button>
            <Button variant="jade" className="max-sm:size-10 max-sm:p-0" render={<Link to="/displays" />}>
              <StudioIcon icon={Add01Icon} aria-hidden /><span className="max-sm:sr-only">New display</span></Button>
          </div>
        </>}
      </header>
      <div className="flex flex-1 flex-col border-t border-haku-divider-subtle">
        {loading ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading overview…</p>
          : fleet.error ? <div className="p-4 sm:px-6 lg:px-10"><Alert variant="error">{problemMessage(fleet.error)}</Alert></div>
          : <>
            {owner ? <OwnerDashboard range={range} displays={displays} integrations={integrations.data ?? []} />
              : <EditorDisplays displays={displays} spaceNames={spaceNames} />}
            {/* The column line carries on to the bottom of the canvas. */}
            <div aria-hidden className="w-60 flex-1 border-e border-haku-divider-subtle max-md:hidden" />
          </>}
      </div>
    </div>
  </LiveShell>
}

/** The displays an Editor can open. Previews are Owner-only, so these are rows. */
function EditorDisplays({ displays, spaceNames }: { displays: Display[]; spaceNames: Map<string, string> }) {
  return <Band title="Displays" to="/displays" value={`${displays.filter(isOnline).length} / ${displays.length}`} detail="Online now">
    {displays.length ? <ul aria-label="Displays" className="divide-y divide-haku-divider-subtle max-md:mt-4 max-md:border-t max-md:border-haku-divider-subtle">
      {displays.map(display => <li key={display.id}>
        <Link to={`/displays/${display.id}`} className="flex items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-haku-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-6 lg:pe-10">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{display.name}</span>
            <span className="block truncate text-xs text-haku-secondary">{displayMeta(display, spaceNames.get(display.spaceId))}</span>
          </span>
          {!display.lastSeenAt ? <StatusBadge>Not paired</StatusBadge>
            : isOnline(display) ? <StatusBadge tone="positive">Online</StatusBadge> : <StatusBadge tone="warning">Offline</StatusBadge>}
        </Link>
      </li>)}
    </ul> : <p className="px-4 py-4 text-sm text-haku-secondary sm:px-6 md:py-6">No displays in your Spaces yet.</p>}
  </Band>
}

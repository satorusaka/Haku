import {
  Add01Icon,
  ArrowRight02Icon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons"
import { useQuery } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import { studioApi, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useAuthState, useFleet } from "@/api/queries"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { LiveShell } from "@/features/live-shell"
import { useSession } from "@/session/session"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"

import { OwnerDashboard } from "./dashboard"
import { OverviewMock } from "./overview-mock"
import { onlineWindowMs } from "@/lib/display-profile"

function relative(timestamp: string) {
  const minutes = Math.round((Date.now() - Date.parse(timestamp)) / 60_000)
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
  if (Math.abs(minutes) < 60) return format.format(-minutes, "minute")
  if (Math.abs(minutes) < 48 * 60) return format.format(-Math.round(minutes / 60), "hour")
  return format.format(-Math.round(minutes / 1440), "day")
}

function DisplayStatus({ display }: { display: Display }) {
  if (!display.lastSeenAt) return <StatusBadge>Not paired</StatusBadge>
  return Date.now() - Date.parse(display.lastSeenAt) < onlineWindowMs
    ? <StatusBadge tone="positive">Online</StatusBadge>
    : <StatusBadge tone="warning">Offline</StatusBadge>
}

function displayMeta(display: Display, space: string | undefined) {
  const online = display.lastSeenAt && Date.now() - Date.parse(display.lastSeenAt) < onlineWindowMs
  return [space, display.activeRevisionId ? (online ? "Published" : display.lastSeenAt ? `last seen ${relative(display.lastSeenAt)}` : "Published, not paired")
    : "Not published"].filter(Boolean).join(" · ")
}

/**
 * Overview (Haku Flows X7, Z1): displays first, then what needs attention across the installation, integration health and
 * recent activity. Until guided setup is over, Owners go there instead. Editors see their
 * Spaces' displays.
 */
export default function Overview() {
  const session = useSession()
  const owner = session.account.role === "owner"
  const setupOpen = useAuthState().data?.setupOpen
  const fleet = useFleet()
  // Integrations are Owner-only; Editors never request them.
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: ({ signal }) => studioApi.integrations(signal), enabled: owner })
  const phone = useMediaQuery("(width < 768px)")
  const spaceNames = new Map(fleet.spaces.map(space => [space.id, space.name]))
  const displays = [...fleet.displays].sort((a, b) => a.name.localeCompare(b.name))
  const loading = fleet.pending || (owner && integrations.isPending)
  const summary = fleet.pending ? "" : `${displays.length} ${displays.length === 1 ? "display" : "displays"} in ${fleet.spaces.length} ${fleet.spaces.length === 1 ? "Space" : "Spaces"}`

  if (setupOpen) return <Navigate to="/setup" replace />

  const layout = new URLSearchParams(location.search).get("layout")
  if (owner && !loading && layout) return <LiveShell section="overview" title="Overview">
    <OverviewMock variant={layout} summary={summary} displays={displays} spaceNames={spaceNames} integrations={integrations.data ?? []} />
  </LiveShell>
  return <LiveShell section="overview" title="Overview">
    <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
      <header className="mb-6 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl leading-8 font-normal">Overview</h1>
          {summary && <p className="mt-1 text-sm text-haku-secondary sm:mt-2">{summary}</p>}
        </div>
        <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
          {owner && <Button variant="outline" render={<Link to="/people" />}><StudioIcon icon={UserAdd01Icon} />Invite Editor</Button>}
          {owner && <Button variant="jade" render={<Link to="/displays" />}><StudioIcon icon={Add01Icon} />New display</Button>}
        </div>
      </header>
      {loading ? <p role="status" className="flex items-center gap-2 py-6"><Spinner />Loading overview…</p>
        : fleet.error ? <Alert variant="error">{problemMessage(fleet.error)}</Alert>
        : owner ? <OwnerDashboard displays={displays} spaceNames={spaceNames} integrations={integrations.data ?? []} />
        : <DetailSection title="Displays" compact={phone} footer={<Button variant="outline" render={<Link to="/displays" />}>
          Open displays<StudioIcon icon={ArrowRight02Icon} />
        </Button>}>
          {displays.length ? <dl>
            {displays.map(display => <DetailRow key={display.id} label={display.name} meta={displayMeta(display, spaceNames.get(display.spaceId))}>
              <Link to={`/displays/${display.id}`} className="hover:underline"><DisplayStatus display={display} /></Link>
            </DetailRow>)}
          </dl> : <p className="px-4 py-3 text-sm text-haku-secondary">No displays in your Spaces yet.</p>}
        </DetailSection>}
    </div>
  </LiveShell>
}


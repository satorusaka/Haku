import {
  Add01Icon,
  ArrowRight02Icon,
  LockIcon,
  Plug01Icon as PlugIcon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons"
import { useQueries, useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { studioApi, type Display } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { useFleet } from "@/api/queries"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ConnectionStatus } from "@/features/integrations/integration-state"
import { LiveShell } from "@/features/live-shell"
import { actionLabels } from "@/features/operations/activity"
import { useSession } from "@/session/session"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"

/** A display counts as online when it reported in the last five minutes. */
const onlineWindowMs = 5 * 60_000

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
 * Overview (Haku Flows X7, Z1): what needs attention across the installation, then displays, integration health and
 * recent activity. Until the first page is published, Owners see the Get started checklist instead. Editors see their
 * Spaces' displays.
 */
export default function Overview() {
  const session = useSession()
  const owner = session.account.role === "owner"
  const fleet = useFleet()
  // Integrations are Owner-only; Editors never request them.
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: ({ signal }) => studioApi.integrations(signal), enabled: owner })
  const phone = useMediaQuery("(width < 768px)")
  const spaceNames = new Map(fleet.spaces.map(space => [space.id, space.name]))
  const displays = [...fleet.displays].sort((a, b) => a.name.localeCompare(b.name))
  const published = displays.some(display => display.activeRevisionId)
  const loading = fleet.pending || (owner && integrations.isPending)
  const summary = fleet.pending ? "" : `${displays.length} ${displays.length === 1 ? "display" : "displays"} in ${fleet.spaces.length} ${fleet.spaces.length === 1 ? "Space" : "Spaces"}`

  if (owner && !loading && !published) return <GetStarted integrationCount={integrations.data?.length ?? 0} displayCount={displays.length} />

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
        : <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div className="grid gap-6">
            {owner && integrations.data && <ReadOnlyControls integrations={integrations.data.filter(item => !item.allowDeviceControl && item.kind !== "http-json")} />}
            <DetailSection title="Displays" compact={phone} footer={<Button variant="outline" render={<Link to="/displays" />}>
              Open displays<StudioIcon icon={ArrowRight02Icon} />
            </Button>}>
              {displays.length ? <dl>
                {displays.map(display => <DetailRow key={display.id} label={display.name} meta={displayMeta(display, spaceNames.get(display.spaceId))}>
                  <Link to={`/displays/${display.id}`} className="hover:underline"><DisplayStatus display={display} /></Link>
                </DetailRow>)}
              </dl> : <p className="px-4 py-3 text-sm text-haku-secondary">No displays in your Spaces yet.</p>}
            </DetailSection>
          </div>
          {owner && <div className="grid gap-6">
            <DetailSection title="Integrations" compact={phone} footer={<Button variant="outline" render={<Link to="/integrations" />}>
              <StudioIcon icon={PlugIcon} />Open integrations
            </Button>}>
              {integrations.data?.length ? <dl>
                {integrations.data.map(item => <DetailRow key={item.id} label={item.name}><ConnectionStatus status={item.status} /></DetailRow>)}
              </dl> : <p className="px-4 py-3 text-sm text-haku-secondary">No integrations yet.</p>}
            </DetailSection>
            <RecentActivity compact={phone} />
          </div>}
        </div>}
    </div>
  </LiveShell>
}

/** Published controls that only show state because their integration's device control is off. */
function ReadOnlyControls({ integrations }: { integrations: { id: string; name: string }[] }) {
  const impacts = useQueries({
    queries: integrations.map(item => ({
      queryKey: ["integrations", item.id, "write-impact"],
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.integrationWriteImpact(item.id, signal),
    })),
  })
  const rows = impacts.flatMap((impact, index) => (impact.data ?? []).flatMap(display =>
    display.controls.map(control => ({ integration: integrations[index]!.name, display: display.displayName, label: control.resourceLabel }))))
  if (!rows.length) return null
  const first = rows[0]!
  return <Alert variant="info">
    <StudioIcon icon={LockIcon} aria-hidden />
    <AlertTitle>{rows.length === 1 ? "1 published control is read-only." : `${rows.length} published controls are read-only.`}</AlertTitle>
    <AlertDescription>
      {first.label} on {first.display} shows state only{rows.length > 1 ? `, and ${rows.length - 1} more` : ""}. Allow device control for {[...new Set(rows.map(row => row.integration))].join(", ")} to use {rows.length === 1 ? "it" : "them"}.
    </AlertDescription>
  </Alert>
}

function RecentActivity({ compact }: { compact: boolean }) {
  const activity = useQuery({ queryKey: ["overview", "activity"], queryFn: ({ signal }) => studioApi.ownerActivity(null, signal) })
  const events = activity.data?.items.slice(0, 5) ?? []
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
  return <DetailSection title="Recent activity" compact={compact} footer={<Button variant="outline" render={<Link to="/activity" />}>
    Open activity<StudioIcon icon={ArrowRight02Icon} />
  </Button>}>
    {activity.isPending ? <p className="px-4 py-3 text-sm text-haku-secondary">Loading…</p>
      : activity.isError ? <p className="px-4 py-3 text-sm text-haku-secondary">{problemMessage(activity.error)}</p>
      : events.length ? <ul aria-label="Recent activity">
        {events.map(event => <li key={event.id} className="flex min-h-11 items-center gap-3 border-b border-haku-divider-subtle px-4 py-2 text-sm last:border-b-0">
          <span aria-hidden className={event.result === "success" ? "size-1.5 shrink-0 rounded-full bg-haku-positive" : "size-1.5 shrink-0 rounded-full bg-haku-tertiary"} />
          <span className="min-w-0 flex-1 wrap-anywhere">{Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : event.action}</span>
          <time className="font-mono text-xs text-haku-secondary" dateTime={event.at}>{day.format(new Date(event.at))}</time>
        </li>)}
      </ul> : <p className="px-4 py-3 text-sm text-haku-secondary">Changes will appear here as they occur.</p>}
  </DetailSection>
}

/** First run (Z1): four steps to the first display, each done as soon as the server shows it. */
function GetStarted({ integrationCount, displayCount }: { integrationCount: number; displayCount: number }) {
  const session = useSession()
  const steps = [
    { label: "Owner account", done: true, detail: session.account.username, to: null },
    { label: "Integration", done: integrationCount > 0, detail: "Home Assistant, an adapter, or an extension", to: "/integrations/new", action: "Connect an integration" },
    { label: "Display", done: displayCount > 0, detail: "Create it, then pair with a link or QR code", to: "/displays", action: "Create a display" },
    { label: "First page", done: false, detail: "Place widgets in the editor, then publish", to: "/displays", action: "Open a display" },
  ]
  const next = steps.find(step => !step.done)
  return <LiveShell section="overview" title="Overview">
    <div className="max-w-[720px] px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
      <h1 className="text-2xl leading-8 font-normal">Welcome to Haku</h1>
      <p className="mt-2 text-sm text-haku-secondary">Four steps to your first display. This list stays here until a page is published.</p>
      <section aria-labelledby="get-started" className="mt-8 rounded-xl border border-haku-divider-subtle bg-card">
        <div className="flex items-center justify-between border-b border-haku-divider-subtle px-4 py-3">
          <h2 id="get-started">Get started</h2>
          <span className="text-sm text-haku-secondary">{steps.filter(step => step.done).length} of {steps.length} done</span>
        </div>
        <ol>
          {steps.map((step, index) => <li key={step.label}
            className="grid min-h-11 grid-cols-[minmax(0,9rem)_auto_minmax(0,1fr)] items-center gap-3 border-b border-haku-divider-subtle px-4 py-2 text-sm last:border-b-0">
            <span>{index + 1} · {step.label}</span>
            <StatusBadge tone={step.done ? "positive" : "neutral"}>{step.done ? "Done" : "To do"}</StatusBadge>
            <span className="text-xs text-haku-secondary">{step.detail}</span>
          </li>)}
        </ol>
      </section>
      {next?.to && <Button variant="jade" className="mt-5" render={<Link to={next.to} />}>{next.action}</Button>}
    </div>
  </LiveShell>
}

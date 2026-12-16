import { useQuery } from "@tanstack/react-query"
import { ReloadIcon as RefreshIcon, StethoscopeIcon as DiagnosticsIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Link } from "react-router"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ConnectionStatus, useKindLabel } from "@/features/integrations/integration-state"
import { LiveShell } from "@/features/live-shell"
import { lastSeenLabel } from "@/lib/display-profile"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"

export default function Diagnostics() {
  const kindOf = useKindLabel()
  const query = useQuery({ queryKey: ["owner", "diagnostics"], queryFn: ({ signal }) => studioApi.ownerDiagnostics(signal) })
  const phone = useMediaQuery("(width < 768px)")
  const report = query.data
  const integrations = [...(report?.integrations ?? [])].sort((a, b) => a.name.localeCompare(b.name))

  return <LiveShell title="Diagnostics" section="diagnostics">
    <PageHeader title="Diagnostics" description="Installation health, connected displays, and pending work.">
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" loading={query.isFetching} onClick={() => void query.refetch()}>
          <StudioIcon icon={RefreshIcon} aria-hidden />Refresh diagnostics
        </Button>
        {query.dataUpdatedAt > 0 && <p role="status" className="text-sm text-haku-secondary">
          Checked {lastSeenLabel(new Date(query.dataUpdatedAt).toISOString())}
        </p>}
      </div>
    </PageHeader>
    {!report ? query.isPending ? <p role="status" className="px-4 py-4 sm:px-6 lg:px-10">Loading diagnostics…</p> :
      <EmptyState icon={<StudioIcon icon={DiagnosticsIcon} />} title="Couldn’t load diagnostics" description={problemMessage(query.error)} /> :
      <div className="grid gap-5 px-4 pb-8 sm:px-6 lg:px-10">
        {query.isError && <Alert variant="error">Couldn’t refresh diagnostics. The last report is still shown.</Alert>}
        <div className="grid items-start gap-5 md:grid-cols-2">
          <DetailSection title="Installation" compact={phone}>
            <dl>
              <DetailRow label="Server version" mono>{report.serverVersion}</DetailRow>
              <DetailRow label="Schema version" mono>{report.schemaVersion}</DetailRow>
              <DetailRow label="Storage">
                <StatusBadge tone={report.storageReady ? "positive" : "danger"}>{report.storageReady ? "Ready" : "Unavailable"}</StatusBadge>
              </DetailRow>
            </dl>
          </DetailSection>
          <DetailSection title="Runtime" compact={phone}>
            <dl>
              <DetailRow label="Active display connections" mono>{report.socketCount}</DetailRow>
              <DetailRow label="Pending commands" mono>{report.pendingCommands}</DetailRow>
              <DetailRow label="Event rotations active" mono>{report.smartRotations}</DetailRow>
            </dl>
          </DetailSection>
        </div>
        <DetailSection title="Integration health" compact={phone}>
          {integrations.length ? <ul aria-label="Integration health" className="divide-y border-haku-divider-subtle">
            {integrations.map(item => <li key={item.id} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2 text-sm">
              <div className="min-w-24 flex-1 wrap-anywhere">
                <Link className="font-medium underline-offset-4 hover:underline" to={`/integrations/${item.id}`}>{item.name}</Link>
                <p className="text-xs text-haku-secondary">{kindOf(item)}</p>
              </div>
              <span className="text-xs text-haku-secondary">Last contact {item.lastGoodAt ? lastSeenLabel(item.lastGoodAt) : "unavailable"}</span>
              <ConnectionStatus status={item.status} />
            </li>)}
          </ul> : <p className="px-4 py-3 text-sm text-haku-secondary">No integrations configured.</p>}
        </DetailSection>
      </div>}
  </LiveShell>
}

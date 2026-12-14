import { useQuery } from "@tanstack/react-query"
import { studioApi, type Integration, type IntegrationRuntime } from "@/api/client"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { bytes } from "@/features/extensions/runtime-permissions"
import { StatusBadge } from "@/shell/status-badge"
import { integrationKeys } from "./data"
import { useIntegrationConnection } from "./integration-connection"
import { lastContact } from "./integration-state"

/** A connection runs extension code on this server when its endpoint is haku-runtime://… (ADR-041). */
export const runtimeEndpoint = (endpoint: string | undefined) => Boolean(endpoint?.startsWith("haku-runtime://"))

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`
const time = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" })
const shownLogLines = 12

/**
 * "Extension code" (HAK-207): what the module running for this connection is doing, refreshed every 10 seconds while
 * the page is open. Owner-only. Log lines are the module's own and Haku's errors; secrets never reach them.
 */
export function RuntimeStatusSection({ integration, compact }: { integration: Integration; compact: boolean }) {
  const connection = useIntegrationConnection(integration)
  const runtime = runtimeEndpoint(connection.data?.endpoint)
  const status = useQuery({
    queryKey: integrationKeys.runtime(integration.id),
    queryFn: ({ signal }) => studioApi.integrationRuntime(integration.id, signal),
    enabled: runtime,
    refetchInterval: 10_000,
  })
  if (!runtime) return null
  return <DetailSection title="Extension code" compact={compact}>
    {status.data ? <RuntimeRows status={status.data} enabled={integration.enabled} />
      : <dl><DetailRow label="State">{status.isError ? "Unavailable" : "Loading…"}</DetailRow></dl>}
    <p className="px-4 py-3 text-sm text-haku-secondary">
      This connection runs its extension’s code on your Haku server, inside a sandbox. To stop it, disable the connection.
    </p>
  </DetailSection>
}

function RuntimeRows({ status, enabled }: { status: IntegrationRuntime; enabled: boolean }) {
  if (!status.running) return <dl>
    <DetailRow label="State"><StatusBadge>{enabled ? "Not running" : "Stopped"}</StatusBadge></DetailRow>
  </dl>
  const calls = status.calls.catalog + status.calls.refresh + status.calls.invoke + status.calls.message
  const refused = Object.entries(status.refusedBy).sort((first, second) => second[1] - first[1])
  const problems = [
    status.failedCalls ? plural(status.failedCalls, "failed call") : "",
    status.budgetHits ? `${plural(status.budgetHits, "call")} over a time or size limit` : "",
    status.droppedMessages ? plural(status.droppedMessages, "dropped message") : "",
  ].filter(Boolean)
  const logs = status.logs.slice(-shownLogLines).reverse()
  return <>
    <dl>
      <DetailRow label="State"><StatusBadge tone={status.failedCalls ? "warning" : "positive"}>Running</StatusBadge></DetailRow>
      <DetailRow label="Started">{lastContact(status.startedAt)}</DetailRow>
      <DetailRow label="Last refresh">{status.lastRefreshAt ? lastContact(status.lastRefreshAt) : "Not yet"}</DetailRow>
      <DetailRow label="Calls">{problems.length ? `${calls.toLocaleString()} · ${problems.join(" · ")}` : `${calls.toLocaleString()} · no errors`}</DetailRow>
      <DetailRow label="Requests">
        {`${status.requests.toLocaleString()} · ${bytes(status.bytesIn)} received`}
        {status.refused ? <span className="text-haku-secondary">{` · ${status.refused.toLocaleString()} refused`}</span> : null}
      </DetailRow>
      {refused.length > 0 && <DetailRow label="Refused hosts" mono>
        {refused.slice(0, 6).map(([host, count]) => `${host} (${count})`).join(", ")}{refused.length > 6 ? `, ${refused.length - 6} more` : ""}
      </DetailRow>}
      {status.openConnections > 0 && <DetailRow label="Live connections">{status.openConnections}</DetailRow>}
      <DetailRow label="Memory">{status.memory ? bytes(status.memory.rss) : "Unavailable"}</DetailRow>
    </dl>
    <div className="border-t border-haku-divider-subtle px-4 pt-3">
      <h3 className="text-sm text-haku-primary">Recent log</h3>
      {logs.length ? <ol aria-label="Recent log, newest first" className="mt-2 max-h-64 overflow-y-auto font-mono text-xs leading-5">
        {logs.map((line, index) => <li key={`${line.at}-${index}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-2 py-0.5">
          <time dateTime={line.at} className="text-haku-tertiary">{time.format(new Date(line.at))}</time>
          <span className={"w-10 " + (line.level === "error" ? "text-destructive-foreground" : line.level === "warn" ? "text-warning-foreground" : "text-haku-tertiary")}>{line.level}</span>
          <span className="wrap-anywhere text-haku-secondary">{line.message}</span>
        </li>)}
      </ol> : <p className="mt-1 text-sm text-haku-secondary">Nothing logged since it started.</p>}
    </div>
  </>
}

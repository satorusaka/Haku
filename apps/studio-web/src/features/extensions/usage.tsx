import { useQueries } from "@tanstack/react-query"
import { Link } from "react-router"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { runtimeQuery, useIntegrations } from "@/features/integrations/data"
import { bytes, cpu } from "./runtime-permissions"

/** "Usage" (HAK-516): the memory and CPU each connection's code uses on the server now, and their total. */
export function ExtensionUsage({ extensionId }: { extensionId: string }) {
  const connections = (useIntegrations().data ?? []).filter(item => item.kind === "extension" && item.extensionId === extensionId)
  const statuses = useQueries({ queries: connections.map(({ id }) => runtimeQuery(id)) })
  if (!connections.length) return null
  const running = statuses.flatMap(({ data }) => data?.running && data.usage ? [data.usage] : [])
  const summary = (usage: { rss: number; cpuPercent: number }) => `${bytes(usage.rss)} RAM · ${cpu(usage.cpuPercent)} CPU`
  return <DetailSection title="Usage">
    <dl>
      {connections.map(({ id, name }, index) => {
        const status = statuses[index]
        const usage = status?.data?.running ? status.data.usage : null
        return <DetailRow key={id} label={<Link className="underline-offset-2 hover:underline" to={`/integrations/${id}`}>{name}</Link>}>
          {usage ? summary(usage) : status?.isPending ? "Loading…" : status?.data && !status.data.running ? "Not running" : "Unavailable"}
        </DetailRow>
      })}
      {running.length > 1 && <DetailRow label="Total">
        {summary({ rss: running.reduce((sum, item) => sum + item.rss, 0), cpuPercent: running.reduce((sum, item) => sum + item.cpuPercent, 0) })}
      </DetailRow>}
    </dl>
  </DetailSection>
}

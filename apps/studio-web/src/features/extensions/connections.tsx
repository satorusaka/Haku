import { Add01Icon } from "@hugeicons/core-free-icons"
import { useQueries } from "@tanstack/react-query"
import { Link } from "react-router"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { runtimeQuery, useIntegrations } from "@/features/integrations/data"
import { ConnectionStatus } from "@/features/integrations/integration-state"
import { bytes, cpu } from "./runtime-permissions"

const summary = (usage: { memoryBytes: number; cpuPercent: number }) => `${bytes(usage.memoryBytes)} RAM · ${cpu(usage.cpuPercent)} CPU`

/** The memory an extension's running connections use together, or a dash when none runs. */
export function ExtensionMemory({ extensionId }: { extensionId: string }) {
  const integrations = useIntegrations()
  const connections = (integrations.data ?? []).filter(item => item.extensionId === extensionId)
  const used = useQueries({ queries: connections.map(({ id }) => runtimeQuery(id)) }).flatMap(({ data }) => data?.running && data.usage ? [data.usage.memoryBytes] : [])
  return <>{used.length ? bytes(used.reduce((sum, memory) => sum + memory, 0)) : "—"}</>
}

/** An installed extension's connections, with the memory and CPU each one's code uses on the server now (HAK-516). */
export function ExtensionConnections({ extensionId }: { extensionId: string }) {
  const integrations = useIntegrations()
  const connections = (integrations.data ?? []).filter(item => item.extensionId === extensionId)
  const statuses = useQueries({ queries: connections.map(({ id }) => runtimeQuery(id)) })
  const running = statuses.flatMap(({ data }) => data?.running && data.usage ? [data.usage] : [])
  return <section aria-labelledby="extension-connections">
    <div className="flex min-h-9 items-center justify-between gap-3">
      <h2 id="extension-connections" className="text-lg leading-6 font-medium">Connections</h2>
      <Button variant="ghost" className="-me-2" render={<Link to={`/integrations/new?extension=${extensionId}`} />}><StudioIcon icon={Add01Icon} aria-hidden />Add</Button>
    </div>
    {connections.length ? <ul className="mt-1 divide-y divide-haku-divider-subtle">
      {connections.map(({ id, name, status, blocked }, index) => {
        const runtime = statuses[index]
        const usage = runtime?.data?.running ? runtime.data.usage : null
        return <li key={id} className="flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <Link className="min-w-0 flex-1 basis-40 truncate text-sm font-medium hover:underline" to={`/integrations/${id}`}>{name}</Link>
          <span className="text-xs text-haku-secondary tabular-nums">{usage ? summary(usage)
            : runtime?.isPending ? "Loading…" : runtime?.data && !runtime.data.running ? "Not running" : "Usage unavailable"}</span>
          <ConnectionStatus status={status} blocked={blocked} />
        </li>
      })}
      {running.length > 1 && <li className="flex min-h-11 items-center justify-between gap-4 text-xs text-haku-secondary tabular-nums">Total <span>
        {summary({ memoryBytes: running.reduce((sum, item) => sum + item.memoryBytes, 0), cpuPercent: running.reduce((sum, item) => sum + item.cpuPercent, 0) })}
      </span></li>}
    </ul> : <p className="mt-2 text-sm text-haku-secondary">{integrations.isPending ? "Loading…" : integrations.isError ? "Couldn’t load connections." : "No connections yet"}</p>}
  </section>
}

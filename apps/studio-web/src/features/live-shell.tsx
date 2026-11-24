import type { ReactNode } from "react"

import { useFleet, useServerReady } from "@/api/queries"
import type { Crumb } from "@/components/haku/breadcrumb"
import { AppShell } from "@/shell/app-shell"

/** The shell with live data: server readiness from /health/ready and the display count. */
export function LiveShell({ crumbs, children }: { crumbs: Crumb[]; children: ReactNode }) {
  const ready = useServerReady()
  const fleet = useFleet()
  return (
    <AppShell
      crumbs={crumbs}
      serverStatus={ready.isPending ? "checking" : ready.data ? "online" : "offline"}
      counts={{ displays: fleet.pending || fleet.error ? undefined : fleet.displays.length }}
    >
      {children}
    </AppShell>
  )
}

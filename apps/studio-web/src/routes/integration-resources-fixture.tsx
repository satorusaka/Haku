// A Home Assistant connection's Resources with three calendars (HAK-371): each calendar's swatch sets its colour in
// every widget. The catalog lives in the query cache, so a colour the fixture's API answers shows as it does live.
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import type { Integration, IntegrationResource } from "@/api/client"
import { ResourceList } from "@/features/integrations/integration-detail"
import { integrationKeys } from "@/features/integrations/data"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"

const integrationId = "00000000-0000-4000-8000-000000000480"
const resource = (n: number, label: string, capabilities: string[], extra: Partial<IntegrationResource> = {}): IntegrationResource => ({
  id: `00000000-0000-4000-8000-0000000004${n}`, integrationId, label, capabilities, allowDeviceControl: true, availability: "ready",
  enabled: true, disabledAt: null, publishedWidgetCount: 0, ...extra,
})
export const fixtureCatalog: IntegrationResource[] = [
  resource(90, "Family", ["calendar.events.v1", "calendar.range.v1"], { color: "blue", automaticColor: "amber", colorChosen: true, publishedWidgetCount: 2 }),
  resource(91, "Work", ["calendar.events.v1", "calendar.range.v1"], { color: "red", automaticColor: "blue", colorChosen: true, publishedWidgetCount: 1 }),
  resource(94, "Birthdays", ["calendar.events.v1", "calendar.range.v1"], { color: "red", automaticColor: "red", colorChosen: false }),
  resource(95, "Kitchen", ["sensor.number.v1"], { publishedWidgetCount: 1 }),
  resource(96, "Desk lamp", ["light.power.v1"]),
]

export default function IntegrationResourcesFixture() {
  const client = useQueryClient()
  const key = integrationKeys.resources(integrationId)
  const catalog = useQuery({ queryKey: key, queryFn: () => client.getQueryData<IntegrationResource[]>(key) ?? fixtureCatalog,
    initialData: fixtureCatalog, staleTime: Infinity })
  const [search, setSearch] = useState("")
  const groups = navGroups.map(group => ({ ...group, items: group.items.map(item => ({ ...item, to: `/__shell${item.to}` })) }))
  return <AppShell groups={groups} role="owner" preview active="integrations" title="Home Assistant" workspace="Home lab" account={{ username: "kai", role: "owner" }}
    parentCrumb={{ label: "Integrations", to: "/__shell/integrations" }}>
    <div className="px-4 pt-4 pb-4 sm:px-6 lg:px-10">
      <h2 className="text-lg">Resources</h2>
      <p className="mt-3 text-sm text-haku-secondary">Editors can use every enabled resource on displays in their Spaces. Disable a resource to keep
        it out of widget pickers and off every display. A calendar's swatch sets its colour in every widget.</p>
    </div>
    <ResourceList integration={{ id: integrationId } as Integration} resources={catalog.data} search={search} phone={false} clearSearch={() => setSearch("")} />
  </AppShell>
}

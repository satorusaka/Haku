// HAK-371: the Owner sets each calendar's colour once, on the integration's Resources; the editor's lists follow.
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationResource } from "@/api/client"
import { integrationKeys } from "./data"
import { ResourceList } from "./integration-detail"

Element.prototype.getAnimations ??= () => []
afterEach(() => { vi.restoreAllMocks() })

const resource = (id: string, label: string, capabilities: string[], extra: Partial<IntegrationResource> = {}): IntegrationResource => ({
  id, integrationId: "ha", label, capabilities, allowDeviceControl: false, availability: "ready", enabled: true, disabledAt: null, ...extra,
})
const catalog = [
  resource("family", "Family", ["calendar.events.v1", "calendar.range.v1"], { color: "amber", automaticColor: "amber", colorChosen: false }),
  resource("work", "Work", ["calendar.events.v1", "calendar.range.v1"], { color: "blue", automaticColor: "blue", colorChosen: false }),
  resource("kitchen", "Kitchen", ["sensor.number.v1"]),
]

it("gives each calendar a swatch that sets its colour in every widget", async () => {
  const set = vi.spyOn(studioApi, "setResourceColor").mockResolvedValue({ id: "work", color: "green", automaticColor: "blue", colorChosen: true })
  const client = new QueryClient()
  client.setQueryData(integrationKeys.resources("ha"), catalog)
  const editorList = ["spaces", "space", "resources", "values"]
  client.setQueryData(editorList, catalog.map(({ enabled: _enabled, disabledAt: _disabled, ...item }) => item))
  render(<QueryClientProvider client={client}>
    <ResourceList integration={{ id: "ha" } as Integration} resources={catalog} search="" phone={false} clearSearch={() => {}} />
  </QueryClientProvider>)
  // Only calendars have one; the table and the phone list each show it.
  expect(screen.getAllByRole("button", { name: "Colour of Family: Amber" })).toHaveLength(2)
  expect(screen.queryByRole("button", { name: /Colour of Kitchen/ })).toBeNull()
  fireEvent.click(screen.getAllByRole("button", { name: "Colour of Work: Blue" })[0]!)
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Green" }))
  await waitFor(() => expect(set).toHaveBeenCalledWith("ha", "work", "green"))
  // The catalog and the editor's resource list both take the new colour at once.
  await waitFor(() => expect(client.getQueryData<IntegrationResource[]>(integrationKeys.resources("ha"))?.find(item => item.id === "work"))
    .toMatchObject({ color: "green", colorChosen: true }))
  expect(client.getQueryData<{ id: string; color?: string }[]>(editorList)?.find(item => item.id === "work")?.color).toBe("green")
})

// HAK-561: a connection can list 10,000 resources, so its page draws the first ones and adds more as they near the screen.
import { act, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, expect, it, vi } from "vitest"
import type { Integration, IntegrationResource } from "@/api/client"
import { ResourceList } from "./integration-resources"

afterEach(() => { vi.unstubAllGlobals() })

const catalog = Array.from({ length: 10_000 }, (_, index): IntegrationResource => ({
  id: String(index), integrationId: "ha", label: `Sensor ${String(index).padStart(5, "0")}`, capabilities: ["sensor.number.v1"],
  allowDeviceControl: false, availability: "ready", enabled: true, disabledAt: null,
}))

it("draws a long catalog a part at a time, and searches all of it", () => {
  let reachEnd: () => void = () => {}
  vi.stubGlobal("IntersectionObserver", class {
    constructor(notify: (entries: { isIntersecting: boolean }[]) => void) { reachEnd = () => notify([{ isIntersecting: true }]) }
    observe() {}
    disconnect() {}
  })
  const list = (search: string) => <QueryClientProvider client={new QueryClient()}>
    <ResourceList integration={{ id: "ha" } as Integration} resources={catalog} search={search} phone={false} clearSearch={() => {}} />
  </QueryClientProvider>
  const { rerender } = render(list(""))
  const labels = () => within(screen.getByRole("table", { name: "Resources" })).getAllByText(/^Sensor \d/).map(row => row.textContent)
  // The kind’s heading is a row of its own.
  expect(labels()).toHaveLength(199)
  act(() => reachEnd())
  expect(labels()).toHaveLength(399)
  expect(labels().at(-1)).toBe("Sensor 00398")
  rerender(list("sensor 09999"))
  expect(labels()).toEqual(["Sensor 09999"])
})

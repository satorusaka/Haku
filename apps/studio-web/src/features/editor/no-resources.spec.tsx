import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { expect, it } from "vitest"
import type { Integration, IntegrationProvider } from "@/api/client"
import { integrationKeys } from "@/features/integrations/data"
import { SessionProvider, type Role } from "@/session/session"
import { NoResources } from "./no-resources"

const kuma = { id: "kuma", title: "Uptime Kuma", version: "1.0.0" }
const connection = (id: string, name: string, status: Integration["status"], extensionId = kuma.id) => ({ id, name, status, extensionId }) as Integration

function draw({ role = "owner", extension, connections = [], providers = [kuma.id] }: {
  role?: Role; extension?: typeof kuma; connections?: Integration[]; providers?: string[]
}) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
  client.setQueryData(integrationKeys.providers, providers.map(extensionId => ({ extensionId }) as IntegrationProvider))
  client.setQueryData(integrationKeys.list, connections)
  render(<QueryClientProvider client={client}><MemoryRouter>
    <SessionProvider value={{ account: { id: "me", username: "me", role }, signOut: () => {} }}>
      <NoResources capability={extension ? "kuma.monitor.v1" : "weather.forecast.v1"} extension={extension} />
    </SessionProvider>
  </MemoryRouter></QueryClientProvider>)
  return screen.queryAllByRole("link").map(link => [link.textContent, link.getAttribute("href")])
}

it("leads from an extension's widget to that extension's form", () => {
  expect(draw({ extension: kuma })).toEqual([["Set up Uptime Kuma", "/integrations/new?extension=kuma"]])
  expect(screen.getByRole("note")).toHaveTextContent("No matching resources yet. Set up Uptime Kuma")
})

it("opens the extension's connection when it has one, the one with a problem first", () => {
  expect(draw({ extension: kuma, connections: [connection("a", "Attic", "ready"), connection("b", "Basement", "offline"), connection("c", "Aircon", "offline", "other")] }))
    .toEqual([["Open Basement", "/integrations/b"]])
})

it("leads to everything that connects from a built-in widget, or an extension that connects to nothing", () => {
  expect(draw({})).toEqual([["Add integration", "/integrations/new"]])
  expect(screen.getByRole("note")).toHaveTextContent("No weather resources yet. Add integration")
})

it("does the same for an extension of widgets alone", () => {
  expect(draw({ extension: kuma, providers: [] })).toEqual([["Add integration", "/integrations/new"]])
})

it("says one may be turned off when something is connected", () => {
  expect(draw({ connections: [connection("a", "Attic", "ready")] })).toEqual([["Add integration", "/integrations/new"], ["Integrations", "/integrations"]])
  expect(screen.getByRole("note")).toHaveTextContent("Add integration or turn one on in Integrations")
})

it("tells an Editor to ask the Owner, without a link they can't open", () => {
  expect(draw({ role: "editor", extension: kuma })).toEqual([])
  expect(screen.getByRole("note")).toHaveTextContent("No matching resources yet. Ask the Owner to add one.")
})

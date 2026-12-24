// The Settings tab waits for the provider list, so what the Owner opens there isn't replaced when the list arrives.
import { fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider, type IntegrationResource } from "@/api/client"
import IntegrationDetail from "./integration-detail"

vi.mock("@/features/live-shell", () => ({ LiveShell: ({ children }: { children: ReactNode }) => children }))
Element.prototype.getAnimations ??= () => []
beforeEach(() => { vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const id = "00000000-0000-4000-8000-000000000001"
const integration = { id, name: "Home", kind: "home-assistant", extensionId: null, status: "ready", enabled: true, lastGoodAt: null, allowDeviceControl: false } as Integration
const light = { id: "light", integrationId: id, label: "Light", capabilities: ["light.power.v1"], allowDeviceControl: true, availability: "ready", enabled: true, disabledAt: null } as unknown as IntegrationResource
const provider = { id: "home-assistant", kind: "home-assistant", extensionId: null, title: "Home Assistant", builtIn: true, controls: true, apiKey: null, token: null, testableSettings: [],
  settings: [{ key: "note", label: "Note", type: "text", secret: false, required: false, maxLength: 256 }] } as unknown as IntegrationProvider

it("keeps the device control confirmation open when the provider list arrives late", async () => {
  let arrive: (list: IntegrationProvider[]) => void = () => {}
  const providers = new Promise<IntegrationProvider[]>(resolve => { arrive = resolve })
  vi.spyOn(studioApi, "integration").mockResolvedValue(integration)
  vi.spyOn(studioApi, "integrationResources").mockResolvedValue([light])
  vi.spyOn(studioApi, "integrationProviders").mockReturnValue(providers)
  vi.spyOn(studioApi, "integrationConnection").mockResolvedValue({ settings: {} } as never)
  vi.spyOn(studioApi, "integrationWriteImpact").mockResolvedValue([])
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[`/integrations/${id}?tab=settings`]}>
    <Routes><Route path="/integrations/:integrationId" element={<IntegrationDetail />} /></Routes>
  </MemoryRouter></QueryClientProvider>)

  await screen.findByRole("tab", { name: "Settings" })
  const early = screen.queryByRole("switch", { name: "Device control" })
  if (early) fireEvent.click(early)
  arrive([provider])
  await screen.findByText("Note")
  if (!early) fireEvent.click(screen.getByRole("switch", { name: "Device control" }))
  expect(await screen.findByText("Allow device control for Home?")).toBeTruthy()
})

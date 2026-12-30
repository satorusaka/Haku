// A list setting's search (doc 12): asked right after connecting, it waits for the integration instead of failing.
import { RequestError } from "@haku/browser"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { IntegrationSettings } from "./integration-settings"

Element.prototype.getAnimations ??= () => []
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

const places = { key: "places", label: "Other places", type: "choices" as const, maxItems: 10, placeholder: "Add a city", secret: false, required: false, maxLength: 256 }
const provider = { id: "weather", kind: "extension", title: "Weather", builtIn: true, apiKey: null, settings: [places], testableSettings: [] } as unknown as IntegrationProvider
const integration = { id: "one", name: "Weather", kind: "extension", status: "connecting" } as Integration
const search = () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <IntegrationSettings integration={integration} declared={[places]} title="Weather" provider={provider} saved={{}} resources={[]} phone={false} />
  </MemoryRouter></QueryClientProvider>)
  const box = screen.getByRole("combobox", { name: "Add a city" })
  box.focus()
  fireEvent.input(box, { target: { value: "london" } })
  fireEvent.keyDown(box, { key: "ArrowDown" })
}

it("waits for an integration that is still connecting", async () => {
  const london = { value: "51.51,-0.13", label: "London", detail: "England, United Kingdom" }
  let asked = 0
  vi.spyOn(studioApi, "searchIntegrationSettingOptions").mockImplementation(async (_id, _key, query) => {
    if (query === "london" && ++asked === 2) return { options: [london] }
    throw new RequestError(409, { code: "INTEGRATION_NOT_CONNECTED", message: "Conflict" })
  })
  search()
  await screen.findByText("England, United Kingdom", undefined, { timeout: 3000 })
})

it("shows any other failure at once", async () => {
  vi.spyOn(studioApi, "searchIntegrationSettingOptions").mockRejectedValue(new RequestError(503, { code: "TRY_LATER", message: "Busy" }))
  search()
  await screen.findByText("Haku is busy. Wait a moment, then try again.")
})

it("offers this device’s location only over HTTPS, where browsers share it", async () => {
  const place = { key: "place", label: "Place", type: "location" as const, secret: false, required: false, maxLength: 256 }
  const open = async () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
      <IntegrationSettings integration={integration} declared={[place]} title="Weather" provider={{ ...provider, settings: [place] } as unknown as IntegrationProvider}
        saved={{ place: { value: JSON.stringify({ mode: "custom", latitude: 1.35, longitude: 103.82 }) } } as never} resources={[]} phone={false} />
    </MemoryRouter></QueryClientProvider>)
    fireEvent.click(screen.getByRole("button", { name: "Change…" }))
    await screen.findByLabelText("Latitude")
  }
  vi.spyOn(studioApi, "household").mockResolvedValue({ location: null } as never)
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { geolocation: {} }))
  vi.stubGlobal("isSecureContext", true)
  await open()
  expect(screen.getByRole("button", { name: "Use this device’s location" })).toBeInTheDocument()
  cleanup()
  vi.stubGlobal("isSecureContext", false)
  await open()
  expect(screen.queryByRole("button", { name: "Use this device’s location" })).toBeNull()
})

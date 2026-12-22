// Setup's Weather row (HAK-520): on by itself once Haku knows where home is, and off for good once the Owner says so.
import { RequestError } from "@haku/browser"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { SessionProvider } from "@/session/session"
import { WeatherRow } from "./weather-row"

const provider = { id: "w", kind: "extension", extensionId: "w", title: "Weather", endpoint: "haku-runtime://haku.open-meteo", controls: false } as IntegrationProvider
const connection = { id: "one", kind: "extension", extensionId: "w", name: "Weather", status: "ready" } as Integration
const reading = (value: object) => [{ id: "home", label: "Home", availability: "ready", allowDeviceControl: false, capabilities: ["weather.forecast.v1"],
  values: { "weather.forecast.v1": { credit: "Open-Meteo", ...value } } }]
type Props = Partial<Parameters<typeof WeatherRow>[0]>

function draw(props: Props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const row = (next: Props) => <StrictMode><QueryClientProvider client={client}>
    <SessionProvider value={{ account: { id: "kai", username: "kai", role: "owner" }, signOut: () => {} }}>
      <WeatherRow provider={provider} connection={undefined} resources={[]} located hasWeather={false} onLocate={() => {}} {...props} {...next} />
    </SessionProvider>
  </QueryClientProvider></StrictMode>
  const { rerender, unmount } = render(row({}))
  return { update: (next: Props) => rerender(row(next)), unmount }
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(studioApi, "createIntegration").mockResolvedValue(connection)
  vi.spyOn(studioApi, "retireIntegration").mockResolvedValue(undefined as never)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it("connects by itself, once", async () => {
  const { update } = draw()
  await waitFor(() => expect(studioApi.createIntegration).toHaveBeenCalledTimes(1))
  expect(studioApi.createIntegration).toHaveBeenCalledWith({ kind: "extension", extensionId: "w", endpoint: provider.endpoint, allowDeviceControl: false })
  update({ connection })
  expect(await screen.findByText("Checking the weather…")).toBeInTheDocument()
  expect(screen.getByRole("switch", { name: "Weather" })).toBeChecked()
})

it("reads the weather outside", () => {
  draw({ connection, resources: reading({ temperature: 27.6, condition: "partly-cloudy" }) as never })
  expect(screen.getByText("28° and partly cloudy · Open-Meteo")).toBeInTheDocument()
  expect(studioApi.createIntegration).not.toHaveBeenCalled()
})

it("stays off once turned off", async () => {
  const { update, unmount } = draw({ connection })
  fireEvent.click(screen.getByRole("switch", { name: "Weather" }))
  await waitFor(() => expect(studioApi.retireIntegration).toHaveBeenCalledWith("one"))
  update({ connection: undefined })
  await waitFor(() => expect(screen.getByRole("switch", { name: "Weather" })).not.toBeChecked())
  expect(screen.getByText("From Open-Meteo")).toBeInTheDocument()
  unmount()
  draw()
  expect(screen.getByRole("switch", { name: "Weather" })).not.toBeChecked()
  expect(studioApi.createIntegration).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("switch", { name: "Weather" }))
  await waitFor(() => expect(studioApi.createIntegration).toHaveBeenCalledTimes(1))
})

it("asks for the home location first, then turns on", async () => {
  const onLocate = vi.fn()
  const { update } = draw({ located: false, onLocate })
  expect(screen.getByText("Needs your home location")).toBeInTheDocument()
  expect(studioApi.createIntegration).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Set location" }))
  expect(onLocate).toHaveBeenCalled()
  update({ located: true })
  await waitFor(() => expect(studioApi.createIntegration).toHaveBeenCalledTimes(1))
})

it("leaves weather from another integration alone", () => {
  draw({ hasWeather: true })
  expect(screen.getByRole("switch", { name: "Weather" })).not.toBeChecked()
  expect(studioApi.createIntegration).not.toHaveBeenCalled()
})

it("says so when it can't connect, and lets the Owner try again", async () => {
  vi.mocked(studioApi.createIntegration).mockRejectedValue(new RequestError(422, { code: "INTEGRATION_TEST_FAILED", message: "No", testResult: "unreachable" }))
  draw()
  expect(await screen.findByText("Couldn’t reach Open-Meteo. Try again.")).toBeInTheDocument()
  expect(screen.getByRole("switch", { name: "Weather" })).not.toBeChecked()
  expect(studioApi.createIntegration).toHaveBeenCalledTimes(1)
})

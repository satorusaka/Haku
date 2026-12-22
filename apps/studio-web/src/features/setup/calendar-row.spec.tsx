// Setup's Calendar row (HAK-555): the first link connects the Calendar extension, later ones join its list.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { CalendarRow } from "./calendar-row"

Element.prototype.getAnimations ??= () => []
beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const provider = { id: "c", kind: "extension", extensionId: "c", title: "Calendar", endpoint: "haku-runtime://haku.calendar-links", settings: [{
  key: "calendars", label: "Calendars", help: "Haku only reads it.", type: "addresses", maxItems: 2, required: true, secret: false, maxLength: 256,
  addresses: { item: "calendar", guides: [{ title: "Google", field: "Secret address", steps: ["Copy it"] }] },
}] } as unknown as IntegrationProvider
const connection = { id: "one", kind: "extension", extensionId: "c", name: "Calendar", status: "ready" } as Integration
const family = { id: "f1", label: "Family", host: "calendar.google.com" }, work = { id: "w1", label: "Work", host: "outlook.live.com" }
const link = "https://calendar.google.com/calendar/ical/private-abc/basic.ics"
const draw = (current?: Integration) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <CalendarRow provider={provider} connection={current} phone={false} /></QueryClientProvider>)
const has = (...items: object[]) => vi.spyOn(studioApi, "integrationConnection").mockResolvedValue({ settings: { calendars: { value: JSON.stringify(items) } } } as never)
async function addSchool(button: string) {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: "School", detail: "42 events" })
  fireEvent.click(await screen.findByRole("button", { name: button }))
  fireEvent.change(await screen.findByLabelText("Secret address"), { target: { value: link } })
  await act(() => vi.advanceTimersByTimeAsync(500))
  await screen.findByText("Found School, 42 events")
  fireEvent.click(screen.getByRole("button", { name: "Add calendar" }))
}

it("connects with the first calendar", async () => {
  const create = vi.spyOn(studioApi, "createIntegration").mockResolvedValue(connection)
  draw()
  expect(screen.getByText("Google, Apple, Outlook and more")).toBeInTheDocument()
  await addSchool("Add a calendar")
  await waitFor(() => expect(create).toHaveBeenCalledOnce())
  expect(create).toHaveBeenCalledWith({ kind: "extension", extensionId: "c", endpoint: provider.endpoint, allowDeviceControl: false, settings: { calendars: JSON.stringify([{ label: "School", url: link }]) } })
})

it("names the calendars and adds another to them", async () => {
  has(family)
  const update = vi.spyOn(studioApi, "updateIntegrationSettings").mockResolvedValue(connection)
  draw(connection)
  expect(await screen.findByText("Family")).toBeInTheDocument()
  await addSchool("Add another calendar")
  await waitFor(() => expect(update).toHaveBeenCalledWith("one", { calendars: JSON.stringify([family, { label: "School", url: link }]) }))
})

it("stops at the most calendars it can hold", async () => {
  has(family, work)
  draw(connection)
  expect(await screen.findByText("Family and Work")).toBeInTheDocument()
  expect(screen.queryByRole("button")).toBeNull()
})

it("says so when a calendar can’t be read", async () => {
  has(family)
  draw({ ...connection, status: "offline" } as Integration)
  expect(await screen.findByText("Not connected. Check it in Integrations.")).toBeInTheDocument()
})

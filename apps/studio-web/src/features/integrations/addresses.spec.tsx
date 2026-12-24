// Lists of private links, such as calendars (HAK-555): a pasted link is named before it is saved, and never shown again.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { Connect } from "./add-integration"
import { IntegrationSettings } from "./integration-settings"

Element.prototype.getAnimations ??= () => []
beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const provider: IntegrationProvider = {
  id: "calendar", kind: "extension", extensionId: "calendar", title: "Calendar", description: null, icon: null, iconUrl: null, builtIn: true, credit: null, guide: null, connections: 1,
  endpoint: "haku-runtime://haku.calendar-links", address: null, signsInAtAddress: false, token: null, controls: false, household: false, capabilities: [], photos: false, testableSettings: [], apiKey: null,
  settings: [{
    key: "calendars", label: "Calendars", help: "Haku only reads it.", type: "addresses", maxItems: 3, required: true, secret: false, maxLength: 256,
    addresses: { item: "calendar", guides: [
      { title: "Google", field: "Secret address", steps: ["Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings)", "Copy **Secret address in iCal format**"] },
      { title: "Apple", field: "Calendar link", note: "Anyone with this link can see the calendar.", steps: ["Turn on **Public Calendar**"] },
    ] },
  }],
}
const integration = { id: "one", name: "Calendar", kind: "extension", status: "ready" } as Integration
const family = { id: "f1", label: "Family", host: "calendar.google.com" }, work = { id: "w1", label: "Work", host: "outlook.live.com" }
const link = "https://calendar.google.com/calendar/ical/private-abc/basic.ics"
const show = (children: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>)
const showList = (items: object[] = [family, work]) => show(<IntegrationSettings integration={integration} declared={provider.settings} title="Calendar" provider={provider}
  saved={{ calendars: { value: JSON.stringify(items) } }} resources={[]} phone={false} />)
async function paste(label: string, value: string) {
  fireEvent.change(await screen.findByLabelText(label), { target: { value } })
  await act(() => vi.advanceTimersByTimeAsync(500))
}
const saves = () => vi.spyOn(studioApi, "updateIntegrationSettings").mockResolvedValue({ ...integration })
const saved = (update: ReturnType<typeof saves>) => JSON.parse(update.mock.calls[0]![1].calendars!) as unknown

it("adds a calendar once its link is found, under its own name", async () => {
  const check = vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: "School", detail: "42 events" })
  const update = saves()
  showList()
  fireEvent.click(screen.getByRole("button", { name: "Add a calendar" }))
  const dialog = await screen.findByRole("dialog", { name: "Add a calendar" })
  expect(within(dialog).getByRole("link", { name: "Google Calendar settings" }).getAttribute("href")).toBe("https://calendar.google.com/calendar/r/settings")
  const add = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Add calendar" })
  expect(add.disabled).toBe(true)
  await paste("Secret address", ` ${link} `)
  await screen.findByText("Found School, 42 events")
  expect(check).toHaveBeenCalledExactlyOnceWith({ extensionId: "calendar", key: "calendars", url: link })
  expect(screen.getByLabelText("Secret address").getAttribute("type")).toBe("password")
  fireEvent.click(add)
  await waitFor(() => expect(update).toHaveBeenCalledOnce())
  expect(saved(update)).toEqual([family, work, { label: "School", url: link }])
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
})

it("shows each service’s steps, and says why a link doesn’t work", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "refused", message: "This link doesn’t work. Copy it again." })
  showList()
  fireEvent.click(screen.getByRole("button", { name: "Add a calendar" }))
  fireEvent.click(await screen.findByRole("radio", { name: "Apple" }))
  expect(screen.getByText("Anyone with this link can see the calendar.")).toBeTruthy()
  await paste("Calendar link", link)
  await screen.findByText("This link doesn’t work. Copy it again.")
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add calendar" }).disabled).toBe(true)
  await paste("Calendar link", "my calendar")
  await screen.findByText("This isn’t a web address.")
})

it("asks for a name when the calendar has none", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: null, detail: "3 events" })
  const update = saves()
  showList([family])
  fireEvent.click(screen.getByRole("button", { name: "Add a calendar" }))
  await paste("Secret address", link)
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Bins" } })
  fireEvent.click(screen.getByRole("button", { name: "Add calendar" }))
  await waitFor(() => expect(update).toHaveBeenCalledOnce())
  expect(saved(update)).toEqual([family, { label: "Bins", url: link }])
})

it("renames, replaces and removes a calendar", async () => {
  const update = saves()
  showList()
  const choose = async (action: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Work options" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: action }))
  }
  await choose("Rename…")
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Office" } })
  fireEvent.click(screen.getByRole("button", { name: "Rename" }))
  await waitFor(() => expect(saved(update)).toEqual([family, { ...work, label: "Office" }]))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

  update.mockClear()
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: "Other", detail: null })
  await choose("Replace link…")
  await paste("Secret address", link)
  fireEvent.click(await screen.findByRole("button", { name: "Replace link" }))
  await waitFor(() => expect(saved(update)).toEqual([family, { ...work, url: link }]))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

  update.mockClear()
  await choose("Remove…")
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }))
  await waitFor(() => expect(saved(update)).toEqual([family]))
})

it("keeps the last calendar and stops at the most it takes", async () => {
  const { unmount } = showList([family])
  fireEvent.click(screen.getByRole("button", { name: "Family options" }))
  await screen.findByRole("menuitem", { name: "Rename…" })
  expect(screen.queryByRole("menuitem", { name: "Remove…" })).toBeNull()
  unmount()
  showList([family, work, { ...work, id: "x", label: "More" }])
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add a calendar" }).disabled).toBe(true)
})

it("connects with a first calendar", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: "Family", detail: "42 events" })
  const create = vi.spyOn(studioApi, "createIntegration").mockResolvedValue(integration)
  show(<Connect provider={provider} phone={false} open onOpenChange={() => {}} finalFocus={() => null} onDismissed={() => {}} />)
  fireEvent.click(await screen.findByRole("button", { name: "Connect" }))
  await screen.findByText("Enter Calendars.")
  await paste("Secret address", link)
  await screen.findByText("Found Family, 42 events")
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  await waitFor(() => expect(create).toHaveBeenCalledOnce())
  expect(JSON.parse(create.mock.calls[0]![0].settings!.calendars!)).toEqual([{ label: "Family", url: link }])
})

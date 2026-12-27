// Calendar servers the Owner signs in to (HAK-557): sign in, choose calendars, and keep the account's password working.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { Connect } from "./add-integration"
import { addressList } from "./addresses"
import type { SavedConnectionSettings } from "./connection-settings"
import { IntegrationSettings } from "./integration-settings"

Element.prototype.getAnimations ??= () => []
beforeAll(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }) })
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const provider: IntegrationProvider = {
  id: "calendar", kind: "extension", extensionId: "calendar", title: "Calendar", description: null, icon: null, iconUrl: null, builtIn: true, credit: null, guide: null, connections: 1,
  endpoint: "haku-runtime://haku.calendar-links", address: null, signsInAtAddress: false, token: null, controls: false, household: false, capabilities: [], photos: false, testableSettings: [], apiKey: null,
  settings: [{
    key: "calendars", label: "Calendars", help: "Haku only reads it.", type: "addresses", maxItems: 4, required: true, secret: false, maxLength: 256,
    addresses: { item: "calendar", guides: [
      { title: "Apple", steps: ["Generate a password"], field: "Calendar address",
        account: { server: "https://caldav.icloud.com", title: "iCloud", username: "Apple Account email", password: "App-specific password", note: "Haku only reads calendars.", refused: "Apple didn’t accept this." },
        link: { label: "Use a public link instead", field: "Calendar link", steps: ["Turn on **Public Calendar**"] } },
      { title: "Other", steps: [], field: "Calendar link or server address", note: "Works with Nextcloud.", account: { username: "Username", password: "Password", note: "Use an app password." } },
    ] },
  }],
}
const integration = { id: "one", name: "Calendar", kind: "extension", status: "ready" } as Integration
const home = "https://p01-caldav.icloud.com/1/calendars/"
const onServer = [{ label: "Family", url: `${home}family/`, color: "#34c759" }, { label: "Home", url: `${home}home/` }, { label: "Work", url: `${home}work/`, color: "#ff9f0a" }]
const found = { result: "found" as const, url: home, calendars: onServer }
const family = { id: "f1", label: "Family", host: "p01-caldav.icloud.com", account: "a1", color: "#34c759" }
const bins = { id: "b1", label: "Bins", host: "example.com" }
const icloud = { id: "a1", label: "iCloud", host: "p01-caldav.icloud.com", username: "alex@example.com", refused: false }
const show = (children: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>)
const showList = (items: object[] = [bins], accounts: (typeof icloud)[] = []) => show(<IntegrationSettings integration={integration} declared={provider.settings} title="Calendar"
  provider={provider} saved={{ calendars: { value: JSON.stringify(items), accounts } } as SavedConnectionSettings} resources={[]} phone={false} />)
const signsIn = (answer: Awaited<ReturnType<typeof studioApi.checkAddressAccount>>) => vi.spyOn(studioApi, "checkAddressAccount").mockResolvedValue(answer)
const saves = () => vi.spyOn(studioApi, "updateIntegrationSettings").mockResolvedValue({ ...integration })
const saved = (update: ReturnType<typeof saves>) => JSON.parse(update.mock.calls[0]![1].calendars!) as unknown
const type = async (label: string, value: string) => { fireEvent.change(await screen.findByLabelText(label), { target: { value } }) }
const press = async (name: string) => { fireEvent.click(await screen.findByRole("button", { name })) }
const choose = async (account: string, action: string) => { await press(`${account} options`); fireEvent.click(await screen.findByRole("menuitem", { name: action })) }

async function signIn() {
  await press("Add a calendar")
  await type("Apple Account email", " alex@example.com ")
  await type("App-specific password", "abcd-efgh")
  await press("Sign in")
}

it("signs in, then adds the calendars the Owner picks", async () => {
  const check = signsIn(found), update = saves()
  showList()
  await signIn()
  const dialog = await screen.findByRole("dialog", { name: "Choose calendars" })
  expect(check).toHaveBeenCalledExactlyOnceWith({ extensionId: "calendar", key: "calendars", url: "https://caldav.icloud.com", username: "alex@example.com", password: "abcd-efgh" })
  expect(within(dialog).getByText("From iCloud. Haku only reads them.")).toBeTruthy()
  expect(within(dialog).getByRole<HTMLButtonElement>("button", { name: "Add calendars" }).disabled).toBe(true)
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Family" }))
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Work" }))
  await press("Add 2 calendars")
  await waitFor(() => expect(update).toHaveBeenCalledOnce())
  const [first, account, ...links] = saved(update) as { id: string }[]
  expect(first).toEqual(bins)
  expect(account).toEqual({ kind: "account", id: expect.stringMatching(/^[a-z0-9]{1,16}$/), label: "iCloud", url: home, username: "alex@example.com", password: "abcd-efgh" })
  expect(links).toEqual([{ ...onServer[0], account: account!.id }, { ...onServer[2], account: account!.id }])
})

it("says why Apple didn’t take the password, and goes back to the form", async () => {
  signsIn({ result: "rejected" })
  showList()
  await signIn()
  expect(await screen.findByText("Apple didn’t accept this.")).toBeTruthy()
  signsIn(found)
  await type("App-specific password", "other")
  expect(screen.queryByText("Apple didn’t accept this.")).toBeNull()
  await press("Sign in")
  await screen.findByRole("dialog", { name: "Choose calendars" })
  await press("Back")
  expect((await screen.findByLabelText<HTMLInputElement>("Apple Account email")).value).toBe(" alex@example.com ")
})

it("takes no more calendars than the list holds", async () => {
  signsIn(found)
  showList([bins, { ...bins, id: "b2" }, { ...bins, id: "b3" }])
  await signIn()
  fireEvent.click(await screen.findByRole("checkbox", { name: "Home" }))
  expect(screen.getByRole("checkbox", { name: "Work" }).getAttribute("aria-disabled")).toBe("true")
  expect(screen.getByRole("checkbox", { name: "Home" }).getAttribute("aria-disabled")).not.toBe("true")
})

it("still takes a public link", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "found", label: "Club", detail: "3 events" })
  const update = saves()
  showList()
  await press("Add a calendar")
  await press("Use a public link instead")
  expect(screen.getByText("Public Calendar")).toBeTruthy()
  await type("Calendar link", "webcal://example.com/club.ics")
  await act(() => vi.advanceTimersByTimeAsync(500))
  await screen.findByText("Found Club, 3 events")
  await press("Add calendar")
  await waitFor(() => expect(saved(update)).toEqual([bins, { label: "Club", url: "webcal://example.com/club.ics" }]))
})

it("asks for a sign-in when the address is a calendar server", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "signIn" })
  const check = signsIn({ ...found, url: "https://cloud.example.com/dav/", calendars: [{ label: "Home", url: "https://cloud.example.com/dav/home/" }] }), update = saves()
  showList()
  await press("Add a calendar")
  fireEvent.click(await screen.findByRole("radio", { name: "Other" }))
  expect(screen.queryByLabelText("Password")).toBeNull()
  await type("Calendar link or server address", "cloud.example.com")
  await act(() => vi.advanceTimersByTimeAsync(500))
  await screen.findByText("Found a calendar server")
  await type("Username", "alex")
  await type("Password", "secret")
  await press("Sign in")
  // An account's only calendar is already picked.
  await screen.findByText("From cloud.example.com. Haku only reads them.")
  await press("Add calendar")
  expect(check.mock.calls[0]![0]).toMatchObject({ url: "cloud.example.com", username: "alex", password: "secret" })
  await waitFor(() => expect(saved(update)).toMatchObject([bins, { kind: "account", label: "cloud.example.com" }, { label: "Home" }]))
})

it("adds an account’s to-do lists next to its calendars", async () => {
  const home = "https://cloud.example.com/dav/"
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "signIn" })
  // Nextcloud keeps a calendar and a task list at one address.
  signsIn({ ...found, url: home, calendars: [{ label: "Personal", url: `${home}personal/` }, { label: "Personal", url: `${home}personal/`, tasks: true }, { label: "Groceries", url: `${home}groceries/`, tasks: true }] })
  const update = saves()
  showList()
  await press("Add a calendar")
  fireEvent.click(await screen.findByRole("radio", { name: "Other" }))
  await type("Calendar link or server address", "cloud.example.com")
  await act(() => vi.advanceTimersByTimeAsync(500))
  await type("Username", "alex")
  await type("Password", "secret")
  await press("Sign in")
  const dialog = await screen.findByRole("dialog", { name: "Choose calendars and lists" })
  expect(within(dialog).getByText("From cloud.example.com. Haku only reads calendars, and ticks off tasks in lists.")).toBeTruthy()
  const lists = within(within(dialog).getByRole("list", { name: "To-do lists" }))
  fireEvent.click(lists.getByRole("checkbox", { name: "Personal" }))
  expect(within(within(dialog).getByRole("list", { name: "Calendars" })).getByRole("checkbox", { name: "Personal" }).getAttribute("aria-checked")).toBe("false")
  await press("Add 1 list")
  await waitFor(() => expect(update).toHaveBeenCalledOnce())
  expect(saved(update)).toEqual([bins, expect.objectContaining({ kind: "account" }), { label: "Personal", url: `${home}personal/`, account: expect.any(String), tasks: true }])
})

it("tells an account’s to-do lists from its calendars", async () => {
  showList([bins, family, { ...family, id: "l1", label: "Chores", tasks: true }], [icloud])
  expect(screen.getByText("alex@example.com · 1 calendar and 1 list")).toBeTruthy()
  expect(screen.getByText("To-do list · iCloud")).toBeTruthy()
  await choose("iCloud", "Remove…")
  expect(await screen.findByText("Its 1 calendar and 1 list go too.")).toBeTruthy()
})

it("signs in again to an account it has instead of adding it twice", async () => {
  signsIn(found)
  const update = saves()
  showList([family], [icloud])
  await signIn()
  fireEvent.click(await screen.findByRole("checkbox", { name: "Work" }))
  await press("Add calendar")
  await waitFor(() => expect(saved(update)).toMatchObject([family, { kind: "account", id: "a1", password: "abcd-efgh" }, { label: "Work", account: "a1" }]))
})

it("lists accounts, and keeps them when a calendar changes", async () => {
  const update = saves()
  showList([family, bins], [icloud])
  expect(within(screen.getByRole("list", { name: "Accounts" })).getByText("alex@example.com · 1 calendar")).toBeTruthy()
  const calendars = screen.getByRole("list", { name: "Calendars" })
  expect(within(calendars).getByText("iCloud")).toBeTruthy()
  await press("Family options")
  expect(screen.queryByRole("menuitem", { name: "Replace link…" })).toBeNull()
  fireEvent.click(await screen.findByRole("menuitem", { name: "Rename…" }))
  await type("Name", "Us")
  await press("Rename")
  await waitFor(() => expect(saved(update)).toEqual([{ ...family, label: "Us" }, bins, { kind: "account", id: "a1" }]))
})

it("forgets an account with its last calendar", async () => {
  const update = saves()
  showList([family, bins], [icloud])
  await choose("Family", "Remove…")
  await press("Remove")
  await waitFor(() => expect(saved(update)).toEqual([bins]))
})

it("removes an account with its calendars, unless nothing would be left", async () => {
  const update = saves()
  const { unmount } = showList([family, bins], [icloud])
  await choose("iCloud", "Remove…")
  expect(await screen.findByText("Its calendar goes too.")).toBeTruthy()
  await press("Remove")
  await waitFor(() => expect(saved(update)).toEqual([bins]))
  unmount()
  showList([family], [icloud])
  await press("iCloud options")
  await screen.findByRole("menuitem", { name: "Choose calendars…" })
  expect(screen.queryByRole("menuitem", { name: "Remove…" })).toBeNull()
})

it("changes which of an account’s calendars it shows", async () => {
  const check = signsIn({ ...found, calendars: [{ ...onServer[0]!, id: "f1" }, onServer[1]!, onServer[2]!] }), update = saves()
  showList([family, bins], [icloud])
  await choose("iCloud", "Choose calendars…")
  const before = await screen.findByRole("checkbox", { name: "Family" })
  expect(check).toHaveBeenCalledExactlyOnceWith({ integrationId: "one", key: "calendars", account: "a1" })
  expect(before.getAttribute("aria-checked")).toBe("true")
  fireEvent.click(before)
  fireEvent.click(screen.getByRole("checkbox", { name: "Home" }))
  await press("Save calendars")
  await waitFor(() => expect(saved(update)).toEqual([bins, { kind: "account", id: "a1" }, { ...onServer[1], account: "a1" }]))
})

it("replaces a password that stopped working, once the server takes it", async () => {
  const update = saves()
  const check = signsIn({ result: "rejected" })
  showList([family], [{ ...icloud, refused: true }])
  expect(screen.getByText("Password no longer works")).toBeTruthy()
  await press("Replace password")
  const dialog = await screen.findByRole("dialog", { name: "Replace the iCloud password" })
  expect(within(dialog).getByText("Generate a password")).toBeTruthy()
  await type("App-specific password", "wrong")
  fireEvent.click(within(dialog).getByRole("button", { name: "Replace password" }))
  expect(await screen.findByText("Apple didn’t accept this.")).toBeTruthy()
  expect(check).toHaveBeenCalledWith({ integrationId: "one", key: "calendars", account: "a1", password: "wrong" })
  expect(update).not.toHaveBeenCalled()
  signsIn(found)
  await type("App-specific password", "right")
  fireEvent.click(within(dialog).getByRole("button", { name: "Replace password" }))
  await waitFor(() => expect(saved(update)).toEqual([family, { kind: "account", id: "a1", password: "right" }]))
})

it("keeps the accounts in order", () => {
  const other = { ...icloud, id: "a2", label: "Nextcloud" }, work = { ...family, id: "w1", account: "a2" }
  expect(JSON.parse(addressList([family, work], [icloud, other], [{ kind: "account", id: "a1", password: "right" }])))
    .toEqual([family, work, { kind: "account", id: "a1", password: "right" }, { kind: "account", id: "a2" }])
})

it("connects with an account’s calendars", async () => {
  signsIn(found)
  const create = vi.spyOn(studioApi, "createIntegration").mockResolvedValue(integration)
  show(<Connect provider={provider} phone={false} open onOpenChange={() => {}} finalFocus={() => null} onDismissed={() => {}} />)
  await type("Apple Account email", "alex@example.com")
  await type("App-specific password", "abcd-efgh")
  await press("Sign in")
  fireEvent.click(await screen.findByRole("checkbox", { name: "Family" }))
  await press("Connect")
  await waitFor(() => expect(create).toHaveBeenCalledOnce())
  expect(JSON.parse(create.mock.calls[0]![0].settings!.calendars!)).toMatchObject([{ kind: "account", label: "iCloud", password: "abcd-efgh" }, { label: "Family" }])
})

it("doesn’t swap a saved link for a calendar server", async () => {
  vi.spyOn(studioApi, "checkIntegrationAddress").mockResolvedValue({ result: "signIn" })
  showList()
  await choose("Bins", "Replace link…")
  expect(await screen.findByLabelText("Calendar link")).toBeTruthy()
  await type("Calendar link", "cloud.example.com")
  await act(() => vi.advanceTimersByTimeAsync(500))
  await screen.findByText("This is a calendar server. Add it with Add a calendar.")
  expect(screen.queryByLabelText("Password")).toBeNull()
})

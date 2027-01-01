// The inputs an extension's settings can ask for (HAK-842): each control, the form that adds to a list, and a list of forms.
import { RequestError } from "@haku/browser"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { neededSettings, type ConnectionSetting } from "./connection-settings"
import { asksFor } from "./offer"
import { IntegrationSettings } from "./integration-settings"
import { itemRow, readTime, valueText, type SettingFormats } from "./setting-values"

Element.prototype.getAnimations ??= () => []
window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T04:00:00Z") })
  vi.spyOn(studioApi, "household").mockResolvedValue({ location: null, timeZone: "Asia/Singapore", formats: { locale: "en-SG", hourCycle: "h23", weekStart: "monday" } } as never)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

const base = { type: "text" as const, secret: false, required: false, maxLength: 256 }
const field = { type: "text" as const, required: true, maxLength: 256 }
const integration = { id: "one", name: "Trips", kind: "extension", status: "ready" } as Integration
const saves = () => vi.spyOn(studioApi, "updateIntegrationSettings").mockResolvedValue({} as never)
async function open(setting: Partial<ConnectionSetting> & { key: string }, saved?: string) {
  const declared = [{ ...base, label: "Setting", ...setting } as ConnectionSetting]
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>
    <IntegrationSettings integration={integration} declared={declared} title="Trips" phone={false} resources={[]} saved={(saved === undefined ? {} : { [setting.key]: { value: saved } }) as never}
      provider={{ id: "trips", kind: "extension", title: "Trips", builtIn: false, apiKey: null, settings: declared, testableSettings: [] } as unknown as IntegrationProvider} />
  </MemoryRouter></QueryClientProvider>)
  await act(async () => {})
}
const press = (name: string | RegExp) => act(async () => { fireEvent.click(await screen.findByRole("button", { name })) })
const pickDay = (name: RegExp) => act(async () => { fireEvent.click(within(await screen.findByRole("grid")).getByRole("button", { name })) })
async function saved(save: ReturnType<typeof saves>) {
  await press("Save")
  return save.mock.calls[0]![1]
}

it("reads a time the way people type it", () => {
  for (const [typed, time] of [["7:30", "07:30"], ["0730", "07:30"], ["7.30 pm", "19:30"], ["7pm", "19:00"], ["12 am", "00:00"], ["12:15 p.m.", "12:15"], ["23:59", "23:59"]]) expect(readTime(typed!), typed).toBe(time)
  for (const typed of ["", "24:00", "13 pm", "7:60", "noon", "0"]) expect(readTime(typed) ?? "", typed).toBe(typed === "0" ? "00:00" : "")
})

const formats: SettingFormats = { locale: "en-GB", formats: { locale: "en-GB", hourCycle: "h12" }, firstWeekday: 1, today: "2027-01-01" }
it("writes values in the household’s format", () => {
  const text = (setting: object, value: string) => valueText({ ...field, key: "a", label: "Away", ...setting }, value, formats).replace(/\s/g, " ")
  expect(text({ type: "date" }, "2027-02-12")).toBe("12 Feb 2027")
  expect(text({ type: "dateRange" }, "2027-02-12/2027-02-21")).toMatch(/^12\s?–\s?21 Feb 2027$/)
  expect(text({ type: "timeRange" }, "22:00/07:00")).toBe("10:00 pm to 7:00 am")
  expect(text({ type: "duration" }, "90")).toBe("1 h 30 min")
  expect(text({ type: "number", unit: "weeks" }, "2")).toBe("2 weeks")
  expect(text({ type: "choice", multiple: true, options: [{ value: "m", label: "Mon" }, { value: "t", label: "Tue" }] }, '["m","t"]')).toBe("Mon, Tue")
})

it("names a list’s row by its first field, with its colour as a dot", () => {
  const fields = [{ ...field, key: "name", label: "Name" }, { ...field, key: "next", label: "Next", type: "date" as const }, { ...field, key: "color", label: "Colour", type: "color" as const }]
  expect(itemRow(fields, { id: "b1", fields: { name: "Food", next: "2027-01-08", color: "#16a34a" } }, "bin", formats)).toEqual({ value: "b1", label: "Food", detail: "8 Jan 2027", color: "#16a34a" })
})

it("picks a date from a calendar that stops at its limits", async () => {
  const save = saves()
  await open({ key: "date", label: "Leaves on", type: "date", min: "2027-01-05", max: "2027-01-20" })
  await press(/Leaves on/)
  expect(within(await screen.findByRole("grid")).queryByRole("button", { name: /January 4th/ })).toBeDisabled()
  await pickDay(/January 12th/)
  expect(screen.getByRole("button", { name: /Leaves on: Tue,? 12 Jan 2027/ })).toBeInTheDocument()
  expect(await saved(save)).toEqual({ date: "2027-01-12" })
})

it("picks the first and last day of a range in either order, and can empty it", async () => {
  const save = saves()
  await open({ key: "away", label: "Away", type: "dateRange" })
  await press(/Away/)
  await pickDay(/January 21st/)
  await pickDay(/January 12th/)
  expect(await saved(save)).toEqual({ away: "2027-01-12/2027-01-21" })
})

it("empties an optional setting", async () => {
  const save = saves()
  await open({ key: "date", label: "Leaves on", type: "date" }, "2027-02-12")
  await press("Clear Leaves on")
  expect(await saved(save)).toEqual({ date: "" })
})

it("takes typed times, and keeps a range that crosses midnight", async () => {
  const save = saves()
  await open({ key: "quiet", label: "Quiet hours", type: "timeRange" })
  const type = (name: string, value: string) => { const box = screen.getByRole("textbox", { name }); fireEvent.change(box, { target: { value } }); fireEvent.blur(box) }
  type("Quiet hours, from", "10pm")
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
  type("Quiet hours, to", "7")
  expect(screen.getByRole("textbox", { name: "Quiet hours, from" })).toHaveValue("22:00")
  expect(await saved(save)).toEqual({ quiet: "22:00/07:00" })
})

it("takes a duration in hours and minutes", async () => {
  const save = saves()
  await open({ key: "ahead", label: "Remind before", type: "duration", max: 600 })
  const box = screen.getByRole("textbox", { name: "Remind before, minutes" })
  fireEvent.change(box, { target: { value: "90" } })
  expect(box).toHaveValue("90")
  fireEvent.blur(box)
  expect(box).toHaveValue("30")
  expect(await saved(save)).toEqual({ ahead: "90" })
})

it("picks several options, in the order they are listed", async () => {
  const save = saves()
  await open({ key: "days", label: "Days", type: "choice", multiple: true, options: [{ value: "mon", label: "Mon" }, { value: "tue", label: "Tue" }, { value: "wed", label: "Wed" }] }, '["wed"]')
  await press("Mon")
  expect(await saved(save)).toEqual({ days: '["mon","wed"]' })
})

it("keeps line breaks in a text of several lines", async () => {
  const save = saves()
  await open({ key: "note", label: "Note", multiline: true })
  fireEvent.change(screen.getByRole("textbox", { name: /Note/ }), { target: { value: "Shoes off.\nThanks!" } })
  expect(await saved(save)).toEqual({ note: "Shoes off.\nThanks!" })
})

it("finds one item in the service", async () => {
  const save = saves()
  vi.spyOn(studioApi, "searchIntegrationSettingOptions").mockResolvedValue({ options: [{ value: "s1", label: "Kitchen", detail: "Sonos One" }] })
  await open({ key: "speaker", label: "Speaker", type: "choice", search: true })
  const box = screen.getByRole("combobox", { name: "Speaker" })
  box.focus()
  fireEvent.input(box, { target: { value: "kit" } })
  fireEvent.keyDown(box, { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: /Kitchen/ }))
  expect(JSON.parse((await saved(save)).speaker!)).toEqual({ value: "s1", label: "Kitchen", detail: "Sonos One" })
})

const flights = { key: "flights", label: "Flights", type: "choices" as const, maxItems: 50, sorted: true, item: "flight", fields: [
  { ...field, key: "number", label: "Flight number", maxLength: 8 }, { ...field, key: "date", label: "Leaves on", type: "date" as const, min: "today" as const },
] }
const taipei = { value: "2027-01-12 TR805", code: "TR805", label: "Taipei to Singapore" }

it("adds to a list with a form: points out what is missing, looks it up once, and adds the match", async () => {
  const search = vi.spyOn(studioApi, "searchIntegrationSettingOptions").mockResolvedValue({ options: [taipei] })
  const save = saves()
  await open(flights)
  await press("Add a flight")
  const dialog = await screen.findByRole("dialog", { name: "Add a flight" })
  fireEvent.change(within(dialog).getByRole("textbox", { name: /Flight number/ }), { target: { value: "TR805" } })
  await press("Find flight")
  expect(within(dialog).getByText("Choose a date.")).toBeInTheDocument()
  expect(search).not.toHaveBeenCalled()
  await press(/Leaves on/)
  await pickDay(/January 12th/)
  await press("Find flight")
  expect(search).toHaveBeenCalledTimes(1)
  expect(search.mock.calls[0]!.slice(0, 4)).toEqual(["one", "flights", { fields: { number: "TR805", date: "2027-01-12" } }, {}])
  expect(await within(dialog).findByRole("radio", { name: /Taipei to Singapore/ })).toBeChecked()
  await press("Add flight")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(within(screen.getByRole("list", { name: "Flights" })).getByText("TR805")).toBeInTheDocument()
  expect(JSON.parse((await saved(save)).flights!)).toEqual([taipei])
})

it("shows an error at the field the extension names, and looks again after a change", async () => {
  const search = vi.spyOn(studioApi, "searchIntegrationSettingOptions")
    .mockRejectedValueOnce(new RequestError(422, { code: "SETTING_SEARCH_FAILED", message: "", testMessage: "No flight has this number.", field: "number" }))
    .mockResolvedValueOnce({ options: [] })
  await open({ ...flights, fields: [flights.fields[0]!] })
  await press("Add a flight")
  const box = await screen.findByRole("textbox", { name: /Flight number/ })
  fireEvent.change(box, { target: { value: "XX1" } })
  await press("Find flight")
  expect(await screen.findByText("No flight has this number.")).toBeInTheDocument()
  expect(box).toHaveAttribute("aria-invalid", "true")
  fireEvent.change(box, { target: { value: "XX2" } })
  expect(screen.queryByText("No flight has this number.")).toBeNull()
  await press("Find flight")
  expect(await screen.findByText("No matches")).toBeInTheDocument()
  expect(search).toHaveBeenCalledTimes(2)
})

const bins = { key: "bins", label: "Bins", type: "list" as const, maxItems: 3, item: "bin", fields: [
  { ...field, key: "name", label: "Name" }, { ...field, key: "every", label: "Every", type: "number" as const, min: 1, unit: "weeks", default: 1 },
] }
it("adds and edits the items of a list, and an edited one keeps its id", async () => {
  const save = saves()
  await open(bins, JSON.stringify([{ id: "b1", fields: { name: "Food", every: "1" } }]))
  await press("Edit Food")
  fireEvent.change(await screen.findByRole("textbox", { name: /Name/ }), { target: { value: "Food waste" } })
  await press("Done")
  await press("Add a bin")
  await press("Add bin")
  expect(screen.getByText("Enter Name.")).toBeInTheDocument()
  fireEvent.change(screen.getByRole("textbox", { name: /Name/ }), { target: { value: "Paper" } })
  await press("Add bin")
  const list = JSON.parse((await saved(save)).bins!)
  expect(list).toEqual([{ id: "b1", fields: { name: "Food waste", every: "1" } }, { id: expect.stringMatching(/^[a-z0-9]{1,16}$/), fields: { name: "Paper", every: "1" } }])
})

it("asks a new connection only for what its choices need", () => {
  const settings = [
    { ...base, key: "version", label: "Version", type: "choice" as const, required: true, options: [{ value: "2", label: "2" }, { value: "3", label: "3" }] },
    { ...base, key: "password", label: "Password", required: true, secret: true, visibleWhen: { key: "version", equals: "2" } },
    { ...base, key: "apiKey", label: "API key", required: true, secret: true, visibleWhen: { key: "version", equals: "3" } },
    { ...base, key: "note", label: "Note" },
  ]
  expect(neededSettings(settings, {}).map(({ key }) => key)).toEqual(["version"])
  expect(neededSettings(settings, { version: "3" }).map(({ key }) => key)).toEqual(["version", "apiKey"])
  expect(asksFor({ signsInAtAddress: false, apiKey: null, token: null, address: null, settings })).toBe("Nothing")
})

// A form with everything a flight picker needs (HAK-842).
const airport = (key: string, label: string) => ({ ...field, key, label, type: "choice" as const, search: true, placeholder: "City or airport" })
const date = { ...field, key: "date", label: "Leaves on", type: "date" as const, min: "today" as const }
const picker = { key: "flights", label: "Flights", type: "choices" as const, maxItems: 50, item: "flight", find: "auto" as const, forms: [
  { key: "number", label: "By number", fields: [{ ...field, key: "number", label: "Flight number", maxLength: 8 }, date] },
  { key: "route", label: "Route", fields: [airport("from", "From"), airport("to", "To"), date], swap: ["from", "to"] as [string, string] },
] }
const sin = { value: "SIN", label: "Singapore", code: "SIN" }, kix = { value: "KIX", label: "Osaka", detail: "Kansai", code: "KIX" }
const asText = JSON.stringify

it("looks up by itself once the form is filled in, and offers values to try when there is no match", async () => {
  const search = vi.spyOn(studioApi, "searchIntegrationSettingOptions")
    .mockResolvedValueOnce({ options: [], message: "TR805 doesn’t leave that day.", try: [{ date: "2027-01-12" }] }).mockResolvedValueOnce({ options: [taipei] })
  await open(picker)
  await press("Add a flight")
  const dialog = await screen.findByRole("dialog", { name: "Add a flight" })
  const box = within(dialog).getByRole("textbox", { name: /Flight number/ })
  // The calendar is in the form itself, and typing alone asks nothing.
  expect(within(dialog).getByRole("grid")).toBeInTheDocument()
  expect(within(dialog).getByRole("button", { name: "Add flight" })).toBeDisabled()
  fireEvent.change(box, { target: { value: "TR805" } })
  await pickDay(/January 11th/)
  expect(search.mock.calls.map(call => call[2])).toEqual([{ form: "number", fields: { number: "TR805", date: "2027-01-11" } }])
  expect(await within(dialog).findByText("TR805 doesn’t leave that day.")).toBeInTheDocument()
  expect(within(dialog).queryByRole("grid")).toBeNull()
  await press(/^Tue,? 12 Jan$/)
  expect(search).toHaveBeenCalledTimes(2)
  expect(await within(dialog).findByRole("radio", { name: /Taipei to Singapore/ })).toBeChecked()
  // A changed number waits until it is left; the same one again isn't looked up twice.
  fireEvent.change(box, { target: { value: "TR80" } })
  expect(within(dialog).queryByRole("radio", { name: /Taipei/ })).toBeNull()
  fireEvent.change(box, { target: { value: "TR805" } })
  fireEvent.blur(box)
  expect(await within(dialog).findByRole("radio", { name: /Taipei to Singapore/ })).toBeChecked()
  expect(search).toHaveBeenCalledTimes(2)
  await press("Add TR805")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
})

it("finds by another form with searched fields, swaps them, and carries on with the way back", async () => {
  const back = { label: "Add the way back", detail: "Osaka to Singapore", form: "route", fields: { from: asText(kix), to: asText(sin) } }
  const match = { value: "2027-01-12 TR880", code: "TR880", note: "Scoot", label: "Singapore to Osaka", start: { text: "03:05", note: "SIN" }, end: { text: "10:15", note: "KIX" }, length: "6h 10m", next: back }
  const search = vi.spyOn(studioApi, "searchIntegrationSettingOptions").mockImplementation(async (_id, _key, request) =>
    ({ options: "query" in request ? [request.field === "from" ? kix : sin] : [match] }))
  const save = saves()
  await open(picker)
  await press("Add a flight")
  await act(async () => { fireEvent.click(await screen.findByRole("radio", { name: "Route" })) })
  for (const name of ["From", "To"]) {
    const box = screen.getByRole("combobox", { name })
    await act(async () => { box.focus(); fireEvent.input(box, { target: { value: "s" } }); fireEvent.keyDown(box, { key: "ArrowDown" }) })
    await act(async () => { fireEvent.click(await screen.findByRole("option")) })
  }
  expect(search.mock.calls.map(call => call[2])).toContainEqual({ query: "", form: "route", field: "to" })
  expect(screen.getByRole("combobox", { name: "From" })).toHaveValue("Osaka · KIX")
  await press("Swap From and To")
  expect(screen.getByRole("combobox", { name: "From" })).toHaveValue("Singapore · SIN")
  await pickDay(/January 12th/)
  expect(search.mock.calls.at(-1)![2]).toEqual({ form: "route", fields: { from: asText(sin), to: asText(kix), date: "2027-01-12" } })
  expect(await screen.findByRole("radio", { name: /TR880.*Scoot.*03:05.*10:15/ })).toBeChecked()
  await press("Add TR880")
  const done = await screen.findByRole("dialog", { name: "Flight added" })
  await act(async () => { fireEvent.click(within(done).getByRole("button", { name: /Add the way back/ })) })
  expect(screen.getByRole("combobox", { name: "From" })).toHaveValue("Osaka · KIX")
  expect(screen.getByRole("grid")).toBeInTheDocument()
  await press("Cancel")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(JSON.parse((await saved(save)).flights!)).toEqual([{ value: match.value, label: match.label, code: "TR880" }])
})

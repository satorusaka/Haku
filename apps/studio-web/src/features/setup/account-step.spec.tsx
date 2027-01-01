// First run: the setup code from the server log creates the Owner, signs them in and goes on to the household.
import { RequestError } from "@haku/browser"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { keys } from "@/api/queries"
import { AccountStep } from "./account-step"

vi.mock("./wall", () => ({ Wall: () => null, Hello: () => null }))

const code = "A".repeat(43)
const account = { id: "00000000-0000-4000-8000-000000000001", username: "jimmy", role: "owner", active: true, oidcLinked: false } as const

function draw(encrypted = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/setup"]}>
    <Routes>
      <Route path="/setup" element={<AccountStep oidcAvailable={false} encrypted={encrypted} />} />
      <Route path="/setup/household" element={<p>Household</p>} />
    </Routes>
  </MemoryRouter></QueryClientProvider>)
  return client
}

function fill(values: { code?: string; username?: string; password?: string }) {
  if (values.code !== undefined) fireEvent.change(screen.getByLabelText("Setup code"), { target: { value: values.code } })
  if (values.username !== undefined) fireEvent.change(screen.getByLabelText("Username"), { target: { value: values.username } })
  if (values.password !== undefined) fireEvent.change(screen.getByLabelText("Password"), { target: { value: values.password } })
  fireEvent.submit(document.querySelector("form")!)
}

describe("AccountStep", () => {
  beforeEach(() => {
    vi.spyOn(studioApi, "setHouseholdTimeZone").mockResolvedValue(undefined as never)
    vi.spyOn(studioApi, "setHouseholdFormats").mockResolvedValue(undefined as never)
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, "", "/") })

  it("creates the Owner with a trimmed code, saves the browser's time zone and goes on", async () => {
    const bootstrap = vi.spyOn(studioApi, "bootstrapOwner").mockResolvedValue(account as never)
    const client = draw()
    fill({ code: `  ${code}\n`, username: " jimmy ", password: "correct horse battery" })
    expect(await screen.findByText("Household")).toBeInTheDocument()
    expect(bootstrap).toHaveBeenCalledWith(code, "jimmy", "correct horse battery")
    expect(studioApi.setHouseholdTimeZone).toHaveBeenCalledWith(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(client.getQueryData(keys.auth)).toEqual({ bootstrapRequired: false, setupOpen: true, oidcAvailable: false, oidcOnly: false, encrypted: true, account })
  })

  it("goes on when the guesses can't be saved", async () => {
    vi.spyOn(studioApi, "bootstrapOwner").mockResolvedValue(account as never)
    vi.mocked(studioApi.setHouseholdTimeZone).mockRejectedValue(new Error("offline"))
    draw()
    fill({ code, username: "jimmy", password: "correct horse battery" })
    expect(await screen.findByText("Household")).toBeInTheDocument()
  })

  it("takes the code from the logged link and out of the address bar", async () => {
    const bootstrap = vi.spyOn(studioApi, "bootstrapOwner").mockResolvedValue(account as never)
    window.history.replaceState(null, "", `/studio/setup#code=${code}`)
    draw()
    expect(screen.queryByLabelText("Setup code")).toBeNull()
    expect(window.location.hash).toBe("")
    fill({ username: "jimmy", password: "correct horse battery" })
    await waitFor(() => expect(bootstrap).toHaveBeenCalledWith(code, "jimmy", "correct horse battery"))
  })

  it("says when the connection isn't encrypted", () => {
    draw(false)
    expect(screen.getByText(/isn’t encrypted/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Set up HTTPS" })).toHaveAttribute("href", "https://docs.hakudisplay.dev/docs/use/reverse-proxy")
    cleanup()
    draw()
    expect(screen.queryByText(/isn’t encrypted/)).toBeNull()
  })

  it("checks the fields before asking the server", () => {
    const bootstrap = vi.spyOn(studioApi, "bootstrapOwner")
    draw()
    fill({ code: "short", username: "jimmy", password: "short" })
    expect(screen.getByText("Enter the 43-character code from the server log.")).toBeInTheDocument()
    fill({ code })
    expect(screen.getByText("Use at least 12 characters.")).toBeInTheDocument()
    expect(bootstrap).not.toHaveBeenCalled()
  })

  it("explains an expired code from a link on the code field, and prints a new one", async () => {
    vi.spyOn(studioApi, "bootstrapOwner").mockRejectedValue(new RequestError(403, { code: "INVALID_SETUP", message: "Forbidden" }))
    const print = vi.spyOn(studioApi, "printSetupCode").mockResolvedValue(undefined as never)
    window.history.replaceState(null, "", `/studio/setup#code=${code}`)
    draw()
    fill({ username: "jimmy", password: "correct horse battery" })
    expect(await screen.findByRole("alert")).toHaveTextContent("That setup code is wrong or has expired.")
    await waitFor(() => expect(screen.getByLabelText("Setup code")).toHaveFocus())
    fireEvent.click(screen.getByRole("button", { name: "Print a new code" }))
    expect(await screen.findByText("A code that works is in the server log.")).toBeInTheDocument()
    expect(print).toHaveBeenCalledOnce()
  })
})

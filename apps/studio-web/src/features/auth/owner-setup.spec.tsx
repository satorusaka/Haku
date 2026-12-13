// First run: the setup code from the server log creates the Owner and signs them in.
import { RequestError } from "@haku/browser"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { keys } from "@/api/queries"
import { OwnerSetup } from "./owner-setup"

const code = "A".repeat(43)
const account = { id: "00000000-0000-4000-8000-000000000001", username: "jimmy", role: "owner", active: true, oidcLinked: false } as const

function draw() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/sign-in"]}>
    <Routes>
      <Route path="/sign-in" element={<OwnerSetup oidcAvailable={false} />} />
      <Route path="/overview" element={<p>Overview</p>} />
    </Routes>
  </MemoryRouter></QueryClientProvider>)
  return client
}

function fill(values: { code?: string; username?: string; password?: string; confirmation?: string }) {
  if (values.code !== undefined) fireEvent.change(screen.getByLabelText("Setup code"), { target: { value: values.code } })
  if (values.username !== undefined) fireEvent.change(screen.getByLabelText("Username"), { target: { value: values.username } })
  if (values.password !== undefined) fireEvent.change(screen.getByLabelText("Password"), { target: { value: values.password } })
  if (values.confirmation !== undefined) fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: values.confirmation } })
  fireEvent.click(screen.getByRole("button", { name: "Create Owner" }))
}

describe("OwnerSetup", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it("creates the Owner with a trimmed code and opens Studio", async () => {
    const bootstrap = vi.spyOn(studioApi, "bootstrapOwner").mockResolvedValue(account as never)
    const client = draw()
    fill({ code: `  ${code}\n`, username: " jimmy ", password: "correct horse battery", confirmation: "correct horse battery" })
    expect(await screen.findByText("Overview")).toBeInTheDocument()
    expect(bootstrap).toHaveBeenCalledWith(code, "jimmy", "correct horse battery")
    expect(client.getQueryData(keys.auth)).toEqual({ bootstrapRequired: false, oidcAvailable: false, account })
  })

  it("checks the fields before asking the server", () => {
    const bootstrap = vi.spyOn(studioApi, "bootstrapOwner")
    draw()
    fill({ code: "short", username: "jimmy", password: "short", confirmation: "short" })
    expect(screen.getByText("Enter the 43-character code from the server log.")).toBeInTheDocument()
    fill({ code, password: "long enough pass", confirmation: "different pass!!" })
    expect(screen.getByText("Passwords must match.")).toBeInTheDocument()
    expect(bootstrap).not.toHaveBeenCalled()
  })

  it("explains an expired code on the code field", async () => {
    vi.spyOn(studioApi, "bootstrapOwner").mockRejectedValue(new RequestError(403, { code: "INVALID_SETUP", message: "Forbidden" }))
    draw()
    fill({ code, username: "jimmy", password: "correct horse battery", confirmation: "correct horse battery" })
    expect(await screen.findByRole("alert")).toHaveTextContent("That setup code is wrong or has expired.")
    await waitFor(() => expect(screen.getByLabelText("Setup code")).toHaveFocus())
  })
})

// Single sign-on only (HAKU_OIDC_ONLY): the sign-in page goes straight to the provider, except when that would loop or undo a sign-out.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { SignInPage } from "./sign-in"
import { keptReturnPath } from "./return-path"

const assign = vi.fn()

function draw(entry: string | { pathname: string; state: unknown }, oidcOnly = true) {
  vi.spyOn(studioApi, "authState").mockResolvedValue({ bootstrapRequired: false, setupOpen: false, oidcAvailable: true, oidcOnly, encrypted: true, account: null })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<StrictMode><QueryClientProvider client={client}><MemoryRouter initialEntries={[entry]}><SignInPage /></MemoryRouter></QueryClientProvider></StrictMode>)
}

const provider = () => screen.findByRole("button", { name: /Continue with OpenID Connect/ })

describe("SignInPage", () => {
  beforeEach(() => { vi.stubGlobal("location", { ...window.location, assign }) })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); assign.mockReset(); sessionStorage.clear() })

  it("goes to the provider once and keeps the page that was asked for", async () => {
    const start = vi.spyOn(studioApi, "startOidc").mockResolvedValue({ redirectUrl: "https://id.example.com/authorize" })
    draw({ pathname: "/sign-in", state: { from: "/displays/1/editor" } })
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://id.example.com/authorize"))
    expect(start).toHaveBeenCalledTimes(1)
    expect(keptReturnPath()).toBe("/displays/1/editor")
    expect(screen.queryByLabelText("Password")).toBeNull()
  })

  it.each([
    ["signing out", { pathname: "/sign-in", state: { signedOut: true } }],
    ["a session that ended", "/sign-in?ended=1"],
    ["a failed attempt", "/sign-in?oidc=failed"],
  ])("waits for a click after %s", async (_name, entry) => {
    const start = vi.spyOn(studioApi, "startOidc").mockResolvedValue({ redirectUrl: "https://id.example.com/authorize" })
    draw(entry)
    const button = await provider()
    expect(start).not.toHaveBeenCalled()
    expect(screen.queryByLabelText("Password")).toBeNull()
    fireEvent.click(button)
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
  })

  it("shows the button when the provider can't be reached", async () => {
    vi.spyOn(studioApi, "startOidc").mockRejectedValue(new Error("offline"))
    draw("/sign-in")
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(await provider()).toBeEnabled()
  })

  it("keeps the password form otherwise", async () => {
    const start = vi.spyOn(studioApi, "startOidc")
    draw("/sign-in", false)
    expect(await screen.findByLabelText("Password")).toBeInTheDocument()
    expect(await provider()).toBeInTheDocument()
    expect(start).not.toHaveBeenCalled()
  })
})

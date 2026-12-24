// API key sign-in (HAK-540): the key's field links to the page that creates one, and says why a key was refused.
import { RequestError } from "@haku/browser"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { Connect } from "./add-integration"
import { ApiKeyDialog, ApiKeyProblem } from "./api-key"

Element.prototype.getAnimations ??= () => []
afterEach(() => { vi.restoreAllMocks() })

const text = { secret: false, required: true, maxLength: 256 }
const provider: IntegrationProvider = {
  id: "photos", kind: "extension", extensionId: "photos", title: "Immich", description: null, icon: null, iconUrl: null, builtIn: false, credit: null, guide: null, connections: 0,
  endpoint: "haku-runtime://example.photos", address: null, signsInAtAddress: false, token: null, controls: false, household: false, testableSettings: [],
  apiKey: { setting: "apiKey", create: { setting: "address", path: "/user-settings?isOpen=api-keys", scheme: "http" } },
  settings: [{ ...text, key: "address", label: "Server address", type: "address" }, { ...text, key: "apiKey", label: "API key", type: "text", secret: true }],
}
const refusal = (testMessage?: string) => new RequestError(422, {
  code: "INTEGRATION_TEST_FAILED", message: "Unprocessable Content", testResult: "invalidCredentials", ...testMessage ? { testMessage } : {},
})
const integration = { id: "one", name: "Immich", kind: "extension", status: "invalidCredentials" } as Integration
const show = (children: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>)
const link = () => screen.queryByRole("link", { name: "Create a key in Immich" })

it("links to the page that creates a key once the address is typed, and shows a refusal at the field", async () => {
  const create = vi.spyOn(studioApi, "createIntegration").mockRejectedValue(refusal("Turn on album.read for this key."))
  show(<Connect provider={provider} phone={false} open onOpenChange={() => {}} finalFocus={() => null} onDismissed={() => {}} />)
  expect(link()).toBeNull()
  fireEvent.change(await screen.findByRole("textbox", { name: "Server address" }), { target: { value: "192.168.1.20:2283" } })
  expect(link()?.getAttribute("href")).toBe("http://192.168.1.20:2283/user-settings?isOpen=api-keys")
  const key = screen.getByLabelText("API key")
  fireEvent.change(key, { target: { value: "made-up" } })
  fireEvent.click(screen.getByRole("button", { name: "Add integration" }))
  await screen.findByText("Turn on album.read for this key.")
  expect(create).toHaveBeenCalledOnce()
  expect(key.getAttribute("aria-invalid")).toBe("true")
  expect(screen.queryByRole("alert")).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(key))
  fireEvent.change(key, { target: { value: "another" } })
  expect(screen.queryByText("Turn on album.read for this key.")).toBeNull()
})

it("links to the setup guide of an extension that has one", async () => {
  const guide = "https://github.com/example/photos#set-it-up"
  const connect = (guide: string | null) => <Connect provider={{ ...provider, guide }} phone={false} open onOpenChange={() => {}} finalFocus={() => null} onDismissed={() => {}} />
  const { unmount } = show(connect(guide))
  expect((await screen.findByRole("link", { name: "Setup guide" })).getAttribute("href")).toBe(guide)
  unmount()
  show(connect(null))
  await screen.findByRole("textbox", { name: "Server address" })
  expect(screen.queryByRole("link", { name: "Setup guide" })).toBeNull()
})

it("replaces a key only once it is accepted", async () => {
  const update = vi.spyOn(studioApi, "updateIntegrationSettings").mockRejectedValueOnce(refusal()).mockResolvedValueOnce({ ...integration, status: "connecting" })
  const saved = vi.fn(), openChange = vi.fn()
  show(<ApiKeyDialog integration={integration} provider={provider} values={{ address: "https://photos.lan" }} changes={{ address: "https://photos.lan" }}
    phone={false} open onOpenChange={openChange} onSaved={saved} finalFocus={() => null} />)
  expect((await screen.findByRole("link", { name: "Create a key in Immich" })).getAttribute("href")).toBe("https://photos.lan/user-settings?isOpen=api-keys")
  fireEvent.change(screen.getByLabelText("API key"), { target: { value: " bad " } })
  fireEvent.click(screen.getByRole("button", { name: "Replace key" }))
  await screen.findByText("Immich didn’t accept this key.")
  expect(saved).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText("API key"), { target: { value: "good" } })
  fireEvent.click(screen.getByRole("button", { name: "Replace key" }))
  await waitFor(() => expect(saved).toHaveBeenCalledOnce())
  expect(openChange).toHaveBeenCalledWith(false)
  expect(update.mock.calls).toEqual([["one", { address: "https://photos.lan", apiKey: "bad" }], ["one", { address: "https://photos.lan", apiKey: "good" }]])
})

it("says the key stopped working, with the extension’s reason", () => {
  const { rerender } = render(<ApiKeyProblem integration={{ ...integration, problem: "The key was deleted." }} provider={provider} onReplace={() => {}} />)
  expect(screen.getByRole("alert").textContent).toContain("The API key no longer works")
  expect(screen.getByText("The key was deleted.")).toBeTruthy()
  rerender(<ApiKeyProblem integration={{ ...integration, status: "offline" }} provider={provider} onReplace={() => {}} />)
  expect(screen.queryByRole("alert")).toBeNull()
  rerender(<ApiKeyProblem integration={integration} provider={{ ...provider, apiKey: null }} onReplace={() => {}} />)
  expect(screen.queryByRole("alert")).toBeNull()
})

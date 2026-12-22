// The Add widgets and Add page dialogs open before their cards are built, so a long catalog never delays them.
import { screen, waitFor } from "@testing-library/react"
import type { ReactElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { flushSync } from "react-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { PagePicker } from "./page-picker"
import { sampleCatalog } from "./sample"
import { categoryOf, WidgetPicker } from "./widget-picker"

Element.prototype.getAnimations ??= () => []
let root: Root
// Without act, which would run the deferred render before returning.
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false)
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  // Nothing nears view: the cards stay placeholders, as this checks only the order the dialog fills in.
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} })
  root = createRoot(document.body.appendChild(document.createElement("div")))
})
afterEach(() => { flushSync(() => root.unmount()); document.body.replaceChildren(); vi.unstubAllGlobals() })

const show = (ui: ReactElement) => flushSync(() => root.render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>))
const sections = () => screen.getByRole("dialog").querySelectorAll("section")

it.each([
  ["Add widgets", "Search widgets", <WidgetPicker open onOpenChange={() => {}} catalog={sampleCatalog} onAdd={() => {}} />],
  ["Add page", "Search pages", <PagePicker open onOpenChange={() => {}} catalog={sampleCatalog} covers={new Set()} onAdd={() => {}} />],
])("opens %s with its search and buttons first, then its cards", async (title, search, picker) => {
  show(picker)
  expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument()
  expect(screen.getByRole("searchbox", { name: search })).toBeInTheDocument()
  expect(screen.getByText("Cancel")).toBeInTheDocument()
  expect(sections()).toHaveLength(0)
  // The order matters here, not how soon: drawing every built-in can take over a second on a busy machine.
  await waitFor(() => expect(sections().length).toBeGreaterThan(1), { timeout: 4000 })
})

it("lists Photos under Media, not Time & date (HAK-548)", () => {
  const photos = [...sampleCatalog.values()].find(entry => entry.manifest.key === "haku.photos")!
  expect(categoryOf(photos)).toBe("media")
})

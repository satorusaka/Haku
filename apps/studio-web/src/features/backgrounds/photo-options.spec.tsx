// The Photos background's controls (HAK-545): the source, its collections and what happens when they go away.
import { RequestError } from "@haku/browser"
import type { PhotoSource, V1Background } from "@haku/contracts"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from "@haku/renderer-react"
import { useState } from "react"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { SessionProvider } from "@/session/session"
import { BackgroundPicker } from "./background-picker"
import { photosOf } from "./photos"

Element.prototype.getAnimations ??= () => []
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))

const immich: PhotoSource = { integrationId: "00000000-0000-4000-8000-000000000001", name: "Immich", title: "Immich", icon: null, ready: true, picks: ["album", "favourites"], search: true }
const japan = { kind: "album", id: "japan", label: "Japan 2026" }, venice = { kind: "album", id: "venice", label: "Venice" }
const collections = [{ kind: "favourites", label: "Favourites", group: "Library" }, { ...japan, count: 214, group: "Albums" }, { kind: "album", id: "garden", label: "Garden", count: 45, group: "Albums" }]
const saved = (...picks: typeof japan[]) => photosOf(immich.integrationId, picks, null)

let sources = vi.spyOn(studioApi, "photoSources"), browse = vi.spyOn(studioApi, "photoCollections"), preview = vi.spyOn(studioApi, "photoPreview")
beforeEach(() => {
  vi.restoreAllMocks()
  sources = vi.spyOn(studioApi, "photoSources").mockResolvedValue([immich])
  browse = vi.spyOn(studioApi, "photoCollections").mockImplementation(async (_id, cursor) => cursor
    ? { collections: collections.slice(2), photos: [], next: null } : { collections: collections.slice(0, 2), photos: [], next: "more" })
  preview = vi.spyOn(studioApi, "photoPreview").mockResolvedValue({ photos: [{ width: 1600, height: 1200, image: "/photo.webp" }], missing: [] })
})

function show(value: V1Background | null, { role = "owner" as "owner" | "editor", variant = "settings" as "settings" | "inspector" } = {}) {
  const changed = vi.fn()
  function Held() {
    const [background, setBackground] = useState(value)
    return <BackgroundPicker variant={variant} value={background} noneLabel="None" keyColor="#54d8f4" appearance="dark"
      onChange={next => { changed(next); setBackground(next) }} />
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>
    <SessionProvider value={{ account: { id: immich.integrationId, username: "kai", role }, signOut: () => {} }}><Held /></SessionProvider>
  </MemoryRouter></QueryClientProvider>)
  return changed
}
/** Base UI takes a click on an option only after the pointer has been over it and pressed. */
async function choose(menu: string, name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: menu }))
  const option = await screen.findByRole("option", { name })
  fireEvent.mouseMove(option)
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}
const choosePhotos = () => choose("Type", "Photos")

it("changes nothing until collections are picked, then keeps them with their names", async () => {
  const changed = show(null)
  await choosePhotos()
  fireEvent.click(await screen.findByRole("button", { name: /Collections/ }))
  const dialog = await screen.findByRole("dialog", { name: "Choose collections" })
  // Every page is listed, so search finds all of them.
  await within(dialog).findByRole("checkbox", { name: "Garden" })
  expect(changed).not.toHaveBeenCalled()
  const done = within(dialog).getByRole("button", { name: "Done" }) as HTMLButtonElement
  expect(done.disabled).toBe(true)
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Japan 2026" }))
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Garden" }))
  expect(within(dialog).getByText("259 photos")).toBeTruthy()
  fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search collections" }), { target: { value: "gard" } })
  expect(within(dialog).queryByRole("checkbox", { name: "Japan 2026" })).toBeNull()
  fireEvent.click(done)
  expect(changed).toHaveBeenCalledExactlyOnceWith(saved(japan, { kind: "album", id: "garden", label: "Garden" }))
  await waitFor(() => expect(screen.getByRole("button", { name: /Collections/ }).textContent).toContain("Japan 2026, Garden"))
  expect(browse).toHaveBeenCalledTimes(2)
})

it("shows how the photos play, and saves each change", async () => {
  const changed = show(saved(japan), { variant: "inspector" })
  fireEvent.click(await screen.findByRole("switch", { name: "Prefer photos that fit" }))
  expect(changed).toHaveBeenLastCalledWith({ ...saved(japan), orientation: "any" })
  await choose("Change every", "1 hour")
  expect(changed).toHaveBeenLastCalledWith({ ...saved(japan), orientation: "any", interval: 3600 })
})

it("offers to drop a deleted album, but not the last one", async () => {
  preview.mockImplementation(async (_id, picks) => ({ photos: [], missing: picks.filter(pick => pick.id === "venice").map(({ kind, id }) => ({ kind, id })) }))
  const changed = show(saved(japan, venice))
  await screen.findByText("“Venice” was deleted")
  fireEvent.click(screen.getByRole("button", { name: "Remove" }))
  expect(changed).toHaveBeenCalledExactlyOnceWith(saved(japan))
  await waitFor(() => expect(screen.queryByText("“Venice” was deleted")).toBeNull())
})

it("has nothing to remove when every album is gone", async () => {
  preview.mockResolvedValue({ photos: [], missing: [{ kind: "album", id: "venice" }] })
  show(saved(venice))
  await screen.findByText("“Venice” was deleted")
  expect(screen.queryByRole("button", { name: "Remove" })).toBeNull()
})

it("says when the source is offline or can't answer, and keeps the settings", async () => {
  sources.mockResolvedValue([{ ...immich, ready: false }])
  show(saved(japan))
  await screen.findByText("Immich is offline")
  expect(screen.getByRole("combobox", { name: "Order" })).toBeTruthy()
})

it("passes on the source's own reason", async () => {
  preview.mockRejectedValue(new RequestError(422, { code: "PHOTO_SOURCE_FAILED", message: "Unprocessable Content", testMessage: "Immich answered 500." }))
  show(saved(japan))
  await screen.findByText("Immich answered 500.")
})

it("sends an Owner to add a source and an Editor to an Owner", async () => {
  sources.mockResolvedValue([])
  show(null)
  await choosePhotos()
  expect((await screen.findByRole("link", { name: "Add integration" })).getAttribute("href")).toBe("/integrations/new")
})

it("tells an Editor without a source who can add one", async () => {
  sources.mockResolvedValue([])
  show(null, { role: "editor" })
  await choosePhotos()
  await screen.findByText("Ask an Owner to add a photo source")
  expect(screen.queryByRole("link", { name: "Add integration" })).toBeNull()
})

it("draws the photo on the canvas around its focus point, and the key colour until there is one", () => {
  const screenCssPx = { width: 800, height: 480 }, background = { ...saved(japan), dim: 20 }
  const { container, rerender } = render(<DisplayBackground background={background} screenCssPx={screenCssPx} />)
  expect(container.querySelector("img")).toBeNull()
  rerender(<DisplayBackground background={background} screenCssPx={screenCssPx} photo={{ src: "/photo.webp", focus: { x: 0.2, y: 0.4 } }} />)
  const image = container.querySelector("img")!
  expect([image.getAttribute("src"), image.style.objectFit, image.style.objectPosition]).toEqual(["/photo.webp", "cover", "20% 40%"])
  expect((container.querySelector(".hd-background-dim") as HTMLElement).style.opacity).toBe("0.2")
})

describe("a display's photos", () => {
  const screenCssPx = { width: 800, height: 480 }
  const decoded = () => Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: () => Promise.resolve() })
  const draw = (src: string, lowPower = false) => <DisplaySurface style={{ ...defaultDisplayStyle, lowPower }}>
    <DisplayBackground background={{ ...saved(japan), blur: 40 }} screenCssPx={screenCssPx} photo={{ src, playing: true }} />
  </DisplaySurface>
  const layers = (container: HTMLElement) => [...container.querySelectorAll("img")].map(image => [image.getAttribute("src"), image.dataset.entering])

  it("fades a new photo in once it is decoded, then drops the last one", async () => {
    decoded()
    const { container, rerender } = render(draw("/1"))
    expect(layers(container)).toEqual([["/1", undefined]])
    expect(container.querySelector("img")!.style.filter).toBe("")
    rerender(draw("/2"))
    expect(layers(container)).toEqual([["/1", undefined], ["/2", "waiting"]])
    fireEvent.load(container.querySelectorAll("img")[1]!)
    await waitFor(() => expect(layers(container)).toEqual([["/1", undefined], ["/2", "shown"]]))
    fireEvent.transitionEnd(container.querySelectorAll("img")[1]!)
    expect(layers(container)).toEqual([["/2", undefined]])
  })

  it("cuts to it in Low power", async () => {
    decoded()
    const { container, rerender } = render(draw("/1", true))
    rerender(draw("/2", true))
    fireEvent.load(container.querySelectorAll("img")[1]!)
    await waitFor(() => expect(layers(container)).toEqual([["/2", undefined]]))
  })
})

// The photo picker stays quick in an album of thousands: a tick draws that photo again, not the whole grid.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { AlbumIcon } from "@hugeicons/core-free-icons"
import { beforeEach, expect, it, vi } from "vitest"
import { studioApi } from "@/api/client"
import { PhotoPicker } from "./photo-picker"

// Every picture draws this icon under it, so counting it counts the pictures drawn.
const drawn = vi.hoisted(() => ({ icons: [] as unknown[] }))
vi.mock("@/components/haku/icon", () => ({ StudioIcon: ({ icon }: { icon: unknown }) => { drawn.icons.push(icon); return null } }))
Element.prototype.getAnimations ??= () => []
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })

beforeEach(() => {
  vi.spyOn(studioApi, "photoCollections").mockResolvedValue({ collections: [{ kind: "album", id: "a", label: "Family", path: "a", group: "Albums" }], photos: [], next: null })
  vi.spyOn(studioApi, "photosInside").mockResolvedValue({ collections: [], next: null,
    photos: Array.from({ length: 200 }, (_, index) => ({ id: `p${index}`, takenAt: `2026-04-0${1 + index % 9}T10:00:00`, thumbnail: `/${index}.webp` })) })
})

it("draws only the ticked photo again", async () => {
  render(<QueryClientProvider client={new QueryClient()}><PhotoPicker open onOpenChange={() => {}} integrationId="i" value={[]} search onDone={() => {}} /></QueryClientProvider>)
  const dialog = await screen.findByRole("dialog", { name: "Choose photos" })
  const tiles = await within(dialog).findAllByRole("checkbox")
  expect(tiles).toHaveLength(200)
  drawn.icons = []
  fireEvent.click(tiles[3]!)
  expect(tiles[3]!.getAttribute("aria-checked")).toBe("true")
  fireEvent.click(tiles[3]!)
  expect(tiles[3]!.getAttribute("aria-checked")).toBe("false")
  // The tile twice, its picture in the strip, and the one collection beside the grid.
  expect(drawn.icons.filter(icon => icon === AlbumIcon).length).toBeLessThan(10)
})

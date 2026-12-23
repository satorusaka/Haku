// Tapping a photo widget for its next photo (HAK-566): anywhere on the tile, but never through a control on it.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { Widget } from "@haku/renderer-react/widgets"
import type { WidgetManifest } from "@haku/contracts/widgets"

Element.prototype.getAnimations ??= () => []
afterEach(cleanup)

const manifest = {
  formatVersion: 1, kind: "widget", key: "demo.photo", release: "1.0.0", title: "Photo",
  inputs: { lamp: { capability: "light.power.v1" } }, settings: { photos: { kind: "photos", label: "Photos", default: null } },
  layouts: [{ footprint: "4x4", artwork: { image: { ref: "$photo.image" }, fill: "image", tap: "next" }, root: { type: "column", children: [
    { type: "text", text: { ref: "$photo.place" } },
    { type: "button", label: "Lamp", args: { isOn: true }, action: { input: "lamp", action: "setPower" } },
  ] } }],
} as unknown as WidgetManifest

const lamp = { id: "lamp", label: "Lamp", capability: "light.power.v1", availability: "ready" as const, complete: true, actions: ["setPower"], report: { isOn: true } }

it("goes on from anywhere on the photo, its caption included, but not from a control", () => {
  const nextPhoto = vi.fn()
  const { container } = render(<Widget manifest={manifest} footprint="4x4" resources={{ lamp }} onIntent={async () => {}} photo={{ src: "/a.webp", place: "Hokkaido" }} nextPhoto={nextPhoto} />)
  fireEvent.click(container.querySelector("article")!)
  fireEvent.click(screen.getByText("Hokkaido"))
  fireEvent.click(screen.getByRole("button", { name: "Next photo" }))
  expect(nextPhoto).toHaveBeenCalledTimes(3)
  fireEvent.click(screen.getByRole("button", { name: "Lamp" }))
  expect(nextPhoto).toHaveBeenCalledTimes(3)
})

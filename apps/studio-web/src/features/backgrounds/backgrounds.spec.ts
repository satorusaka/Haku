import { describe, expect, it } from "vitest"
import { backgroundOf, describeBackground, filterOf, focusFromPoint, labelFromFile, uploadProblem, usageLabel } from "./backgrounds"

describe("backgrounds in Studio", () => {
  it("describes each kind of background", () => {
    expect(describeBackground(null, "Display default")).toBe("Display default")
    expect(describeBackground({ type: "solid", color: "#101216" })).toBe("#101216")
    expect(describeBackground({ ...backgroundOf("image", "00000000-0000-4000-8000-000000000001"), dim: 20 } as never)).toBe("Image · Fill · dim 20%")
    expect(describeBackground({ ...backgroundOf("image", "00000000-0000-4000-8000-000000000001"), blur: 40 } as never)).toBe("Image · Fill · blur 40%")
    expect(describeBackground({ ...backgroundOf("image", "00000000-0000-4000-8000-000000000001"), dim: 20, filter: filterOf("glass") } as never)).toBe("Image · Fill · Fluted glass · dim 20%")
    expect(describeBackground(backgroundOf("shader"))).toBe("Mesh gradient")
    expect(describeBackground({ type: "shader", preset: "warp", colors: null, speed: 1 })).toBe("Warp")
    const photos = (show: string, picks: object[]) => describeBackground({ type: "photos", source: { integrationId: "", show, picks } } as never)
    expect(photos("collections", [{ kind: "album", id: "a", label: "Holidays 2025" }, { kind: "favourites", label: "Favourites" }])).toBe("Holidays 2025, Favourites")
    expect(photos("photos", [{ kind: "photo", id: "a" }, { kind: "photo", id: "b" }])).toBe("2 photos")
  })

  it("starts a filter at its own amount, keeping the colours only where it has a choice of them", () => {
    expect(filterOf("dither")).toEqual({ preset: "dither", amount: 20, colors: "image" })
    expect(filterOf("halftone", { preset: "dither", amount: 80, colors: "key" })).toEqual({ preset: "halftone", amount: 50, colors: "key" })
    expect(filterOf("paper", { preset: "dither", amount: 80, colors: "key" }).colors).toBe("image")
    expect(filterOf("cmyk", { preset: "dither", amount: 80, colors: "key" })).toEqual({ preset: "cmyk", amount: 10, colors: "image" })
  })

  it("checks uploads before sending them", () => {
    expect(uploadProblem({ type: "image/jpeg", size: 1000 })).toBeNull()
    expect(uploadProblem({ type: "image/gif", size: 1000 })).toBe("Use a JPEG, PNG, WebP or AVIF image.")
    expect(uploadProblem({ type: "image/png", size: 21 * 1024 * 1024 })).toBe("Use an image up to 20 MB.")
    expect(labelFromFile("Kitchen window.final.jpg")).toBe("Kitchen window.final")
    expect(labelFromFile(".png")).toBe("Background")
  })

  it("shows usage and turns a click into a focus point", () => {
    expect(usageLabel(312 * 1024 * 1024, 1024 ** 3)).toBe("312 MB of 1 GB")
    expect(usageLabel(1536, 1024 ** 3)).toBe("2 KB of 1 GB")
    expect(focusFromPoint(50, 150, 200, 100)).toEqual({ x: 0.25, y: 1 })
  })
})

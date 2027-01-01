import type { V1Background, V1ImageFilter } from "@haku/contracts"

// Backgrounds in Studio (ADR-005, HAK-126): a colour, an uploaded image or a Paper shader, for the whole display or
// one page. They're part of the draft, so they reach the display when it's published. Pure helpers.

export type BackgroundKind = "none" | V1Background["type"]
export type ShaderPreset = Extract<V1Background, { type: "shader" }>["preset"]

export const shaderPresets: { id: ShaderPreset; label: string }[] = [
  { id: "meshGradient", label: "Mesh gradient" },
  { id: "grainGradient", label: "Grain gradient" },
  { id: "warp", label: "Warp" },
  { id: "dotOrbit", label: "Dot orbit" },
]

export type ImageFilter = V1ImageFilter
export type FilterPreset = ImageFilter["preset"]

/**
 * The image filters (HAK-838). `slider` names the one amount each has, `start` is where it begins, `thumbnail` the
 * amount that shows best in a small picture, and `colours` whether it can print in the key colour.
 */
export const imageFilters: { id: FilterPreset; label: string; slider: string; start: number; thumbnail: number; colours?: boolean }[] = [
  { id: "paper", label: "Paper", slider: "Strength", start: 50, thumbnail: 90 },
  { id: "glass", label: "Fluted glass", slider: "Size", start: 70, thumbnail: 100 },
  { id: "halftone", label: "Halftone", slider: "Size", start: 50, thumbnail: 125, colours: true },
  { id: "dither", label: "Dither", slider: "Size", start: 20, thumbnail: 100, colours: true },
  { id: "cmyk", label: "CMYK print", slider: "Size", start: 10, thumbnail: 150 },
]

/** The filter a preset starts as. It keeps the last one's colours where it has a choice of them. */
export function filterOf(id: FilterPreset, last?: ImageFilter): ImageFilter {
  const { start, colours } = imageFilters.find(item => item.id === id)!
  return { preset: id, amount: start, colors: colours ? last?.colors ?? "image" : "image" }
}

/** Calm colours for a solid background, dark first. */
export const solidColors = ["#0b0c0e", "#101216", "#1b2230", "#183a2a", "#3a1d2b", "#f4f4f2"] as const

/** A starting background of a kind; an image needs the image to show. */
export function backgroundOf(kind: "solid" | "shader"): V1Background
export function backgroundOf(kind: "image", imageId: string): V1Background
export function backgroundOf(kind: "solid" | "image" | "shader", imageId?: string): V1Background {
  if (kind === "solid") return { type: "solid", color: solidColors[1] }
  if (kind === "image") return { type: "image", imageId: imageId!, fit: "fill", focus: { x: 0.5, y: 0.5 }, dim: 0, blur: 0 }
  return { type: "shader", preset: "meshGradient", colors: null, speed: 1 }
}

/** "Mesh gradient", "Image · Fit · blur 40%", "#101216", or the fallback when there's none. */
export function describeBackground(background: V1Background | null | undefined, none = "None") {
  if (!background) return none
  if (background.type === "solid") return background.color.toLowerCase()
  if (background.type === "image") return `Image · ${background.fit === "fill" ? "Fill" : "Fit"}${background.filter ? ` · ${imageFilters.find(item => item.id === background.filter!.preset)!.label}` : ""}${background.dim ? ` · dim ${background.dim}%` : ""}${background.blur ? ` · blur ${background.blur}%` : ""}`
  if (background.type === "photos") {
    const { show, picks } = background.source
    return show === "collections" ? picks.map(pick => pick.label).join(", ") : picks.length === 1 ? "1 photo" : `${picks.length} photos`
  }
  const preset = shaderPresets.find(item => item.id === background.preset)?.label ?? "Shader"
  return background.speed === 0 ? `${preset} · still` : preset
}

/** "312 MB of 1 GB" for the image allowance. */
export function usageLabel(usedBytes: number, capBytes: number) {
  const size = (bytes: number) => bytes >= 1024 ** 3 ? `${round(bytes / 1024 ** 3)} GB` : bytes >= 1024 ** 2 ? `${round(bytes / 1024 ** 2)} MB` : `${Math.ceil(bytes / 1024)} KB`
  return `${size(usedBytes)} of ${size(capBytes)}`
}
const round = (value: number) => value >= 10 ? Math.round(value) : Math.round(value * 10) / 10

export const uploadTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"]
export const maximumUploadBytes = 20 * 1024 * 1024

/** Why a file can't be uploaded, before sending it; null when it can. */
export function uploadProblem(file: { type: string; size: number }) {
  if (!uploadTypes.includes(file.type)) return "Use a JPEG, PNG, WebP or AVIF image."
  if (file.size > maximumUploadBytes) return "Use an image up to 20 MB."
  return null
}

/** The image's name from its file name: "Kitchen window.jpg" → "Kitchen window". */
export function labelFromFile(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[\p{Cc}\p{Cs}]/gu, "").trim()
  return (base || "Background").slice(0, 120)
}

/** A focus point from a click inside a preview box, clamped and rounded to whole percent. */
export function focusFromPoint(x: number, y: number, width: number, height: number) {
  const clamp = (value: number) => Math.min(1, Math.max(0, Math.round(value * 100) / 100))
  return { x: clamp(x / width), y: clamp(y / height) }
}

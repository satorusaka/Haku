import { useEffect, useState } from 'react'
import { retryImage } from './image-retry.ts'

/** Colours sampled on this page, so a remount (a page swiped back into view) is tinted from its first render. */
const sampledColors = new Map<string, string>()
/** Enough for every image in use. Photos bring a new one every few minutes, so the oldest go. */
const sampledColorsMax = 500

/** The average colour of a loaded image, remembered for `url`. Throws when a cross-origin image can't be read. */
export function sampleImageColor(url: string, image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 8
  const draw = canvas.getContext('2d')
  if (!draw) return undefined
  draw.drawImage(image, 0, 0, 8, 8)
  const data = draw.getImageData(0, 0, 8, 8).data
  let r = 0, g = 0, b = 0
  for (let i = 0; i < data.length; i += 4) { r += data[i]!; g += data[i + 1]!; b += data[i + 2]! }
  const n = data.length / 4
  const hex = '#' + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('')
  sampledColors.delete(url)
  sampledColors.set(url, hex)
  if (sampledColors.size > sampledColorsMax) sampledColors.delete(sampledColors.keys().next().value!)
  return hex
}

/**
 * The average colour of an image as #rrggbb, or undefined until one loads (or when it can't be read). A new url keeps
 * the colour of the last one until its own is sampled, so a track change doesn't flash the untinted surface; a url
 * that can't be loaded or read has no colour, until a later try loads it.
 */
export function useImageColor(url: string | undefined) {
  const [color, setColor] = useState<string>()
  const [unreadable, setUnreadable] = useState<string>()
  const known = url ? sampledColors.get(url) : undefined
  useEffect(() => {
    if (!url || known || typeof Image === 'undefined') return
    let live = true
    let stopRetrying: (() => void) | undefined
    const sample = (image: HTMLImageElement) => {
      try {
        const hex = sampleImageColor(url, image)
        if (hex && live) { setColor(hex); setUnreadable(undefined) }
      } catch {
        // A cross-origin image without CORS can't be read: the system surface.
        if (live) setUnreadable(url)
      }
    }
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => sample(image)
    image.onerror = () => {
      if (!live) return
      setUnreadable(url)
      stopRetrying = retryImage(url, sample, 'anonymous')
    }
    image.src = url
    return () => { live = false; stopRetrying?.() }
  }, [url, known])
  return url && unreadable !== url ? known ?? color : undefined
}

type Hsl = [number, number, number]
function toHsl(r: number, g: number, b: number): Hsl {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function toHex([h, s, l]: Hsl) {
  h = ((h % 360) + 360) % 360
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
}

/**
 * Doc 35 (HAK-382): four colours for a shader from an image's pixels (RGBA), most prominent hue first, weighted by
 * saturation. Each is tuned so white text reads on it: lightness 22–42%, saturation at most 75%. Near-white and
 * near-black pixels don't count; an image with fewer hues repeats its last one, darker.
 */
export function artworkPalette(data: ArrayLike<number>): string[] {
  const bins = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }))
  for (let i = 0; i + 2 < data.length; i += 4) {
    const [h, s, l] = toHsl(data[i]!, data[i + 1]!, data[i + 2]!)
    if (l > 0.92 || l < 0.06) continue
    const bin = bins[Math.floor(h / 30) % 12]!, w = 0.15 + s
    bin.w += w; bin.h += h * w; bin.s += s * w; bin.l += l * w
  }
  const top = bins.filter(bin => bin.w).sort((a, b) => b.w - a.w).slice(0, 4).map(bin => [bin.h / bin.w, bin.s / bin.w, bin.l / bin.w] as Hsl)
  while (top.length < 4) { const [h, s, l] = top[top.length - 1] ?? [210, 0.2, 0.3]; top.push([h, s, Math.max(0.1, l * 0.7)]) }
  return top.map(([h, s, l]) => toHex([h, Math.min(s, 0.75), Math.min(0.42, Math.max(0.22, l))]))
}

/** Tunes any colours (a key-colour ramp) the same way as an artwork palette, for white text. */
export function tuneForWhite(colors: string[]) {
  return colors.map(hex => {
    const n = parseInt(hex.slice(1, 7), 16)
    const [h, s, l] = toHsl(n >> 16 & 255, n >> 8 & 255, n & 255)
    return toHex([h, Math.min(s, 0.75), Math.min(0.42, Math.max(0.22, l))])
  })
}

const sampledPalettes = new Map<string, string[]>()

/** An image's shader palette (artworkPalette), or undefined until it loads or when it can't be read. Kept per url. */
export function useImagePalette(url: string | undefined) {
  const [palette, setPalette] = useState<{ url: string; colors: string[] }>()
  const known = url ? sampledPalettes.get(url) : undefined
  useEffect(() => {
    if (!url || known || typeof Image === 'undefined') return
    let live = true
    let stopRetrying: (() => void) | undefined
    const sample = (image: HTMLImageElement) => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 24
        const draw = canvas.getContext('2d')
        if (!draw) return
        draw.drawImage(image, 0, 0, 24, 24)
        const colors = artworkPalette(draw.getImageData(0, 0, 24, 24).data)
        sampledPalettes.set(url, colors)
        if (live) setPalette({ url, colors })
      } catch { /* A cross-origin image without CORS can't be read: the key-colour ramp. */ }
    }
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => sample(image)
    image.onerror = () => { if (live) stopRetrying = retryImage(url, sample, 'anonymous') }
    image.src = url
    return () => { live = false; stopRetrying?.() }
  }, [url, known])
  return known ?? (palette && palette.url === url ? palette.colors : undefined)
}

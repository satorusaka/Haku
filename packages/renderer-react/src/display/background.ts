import type { V1Background, V1ImageFilter } from '@haku/contracts'
import { hexToOklch, type Appearance, type Backdrop } from './style.ts'
// Background maths (ADR-005, HAK-127): which image rendition to load, the colours a shader uses and the frame it
// shows. Pure functions, so they are testable in Node.

/** Shaders redraw at 30 fps at most, so an animated background costs a display half its refresh budget at worst. */
export const shaderFps = 30
/** The frame a still shader shows (Low power, reduced motion, or speed 0), so every display shows the same picture. */
export const stillFrame = 12_000

export type ImageSize = { width: number; height: number }

/**
 * The screen in device pixels, which the server answers with the smallest image rendition that covers it once cropped
 * to fill. Low power (ADR-030) asks for CSS pixels, so a 2x screen decodes a quarter of the pixels.
 */
export function coverSize(screenCssPx: ImageSize, pixelRatio: number, lowPower: boolean): ImageSize {
  const ratio = lowPower ? 1 : Math.max(1, pixelRatio)
  return { width: Math.ceil(screenCssPx.width * ratio), height: Math.ceil(screenCssPx.height * ratio) }
}

/** The width an image is drawn at in a box, cropped to fill it or fitted inside it. */
export function paintedWidth(box: ImageSize, image: ImageSize, fit: 'fill' | 'fit') {
  if (!image.width || !image.height) return box.width
  const scale = (fit === 'fill' ? Math.max : Math.min)(box.width / image.width, box.height / image.height)
  return image.width * scale
}

/** Four colours around the key colour's hue, dark on a dark display and light on a light one. */
export function keyRamp(keyHex: string, appearance: Appearance) {
  const key = hexToOklch(keyHex)
  const steps = appearance === 'dark'
    ? [{ l: 0.16, c: 0.03, h: 0 }, { l: 0.3, c: 0.08, h: -25 }, { l: Math.min(0.72, key.l), c: Math.min(key.c, 0.14), h: 0 }, { l: 0.22, c: 0.06, h: 30 }]
    : [{ l: 0.96, c: 0.015, h: 0 }, { l: 0.86, c: 0.05, h: -25 }, { l: Math.max(0.7, key.l), c: Math.min(key.c, 0.12), h: 0 }, { l: 0.92, c: 0.04, h: 30 }]
  return steps.map(step => oklchToHex({ l: step.l, c: step.c, h: key.h + step.h }))
}

export type ShaderBackground = Extract<V1Background, { type: 'shader' }>

/** The colours a shader paints with: the author's, or a ramp of the key colour. */
export function shaderColors(background: ShaderBackground, keyHex: string, appearance: Appearance) {
  return background.colors ?? keyRamp(keyHex, appearance)
}

/** Whether the shader moves: never in Low power or with reduced motion, or at speed 0. */
export function shaderAnimates(background: ShaderBackground, lowPower: boolean, reducedMotion: boolean) {
  return background.speed > 0 && !lowPower && !reducedMotion
}

/** The frame, in shader milliseconds, after `elapsedMs` of wall time at the background's speed. */
export function shaderFrame(background: ShaderBackground, elapsedMs: number, animates: boolean) {
  if (!animates) return stillFrame
  const frames = Math.floor((elapsedMs * shaderFps) / 1000 + 1e-9)
  return stillFrame + Math.round((frames * 1000 * background.speed) / shaderFps)
}

/** WCAG relative luminance of #rrggbb. */
export function luminance(hex: string) {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
// Above this luminance a background is light: black would have more contrast on it than white.
const lightAbove = 0.179

/**
 * What a bare tile's content sits on (HAK-827). A flat colour takes the text that reads best on it: `light` has dark
 * text, `dark` white. On a shader or an image the text is always white: `dark` where that is dark enough for it,
 * `shaded` where it is light, so the host shades it (BackgroundShade) and the text takes a soft shadow. A solid colour
 * is read by its luminance, a shader by the average of its colours, and an image by
 * its average colour (`sampled`, once read), as its filter leaves it, under the page's dim. An image not yet read counts as dark under a dim of
 * 40% or more, else it follows the appearance. Without a background the canvas follows the appearance.
 */
export function backdropTone(background: V1Background | null | undefined, appearance: Appearance, keyHex: string, sampled?: string): Backdrop {
  if (!background) return appearance
  const tone = (light: boolean): Backdrop => light ? 'shaded' : 'dark'
  if (background.type === 'solid') return luminance(background.color) > lightAbove ? 'light' : 'dark'
  if (background.type === 'shader') {
    const colors = shaderColors(background, keyHex, appearance)
    return tone(colors.reduce((sum, color) => sum + luminance(color), 0) / colors.length > lightAbove)
  }
  const read = sampled && /^#[0-9a-f]{6}$/i.test(sampled) ? sampled : undefined
  const color = background.filter ? filteredColor(background.filter, read, keyHex, appearance) : read
  if (!color) return tone(background.dim < 40 && appearance === 'light')
  const keep = 1 - background.dim / 100
  return tone(luminance(mapChannels(color, value => value * keep)) > lightAbove)
}

const channels = [1, 3, 5]
const channelOf = (hex: string, offset: number) => parseInt(hex.slice(offset, offset + 2), 16)
const mapChannels = (hex: string, change: (value: number, offset: number) => number) =>
  '#' + channels.map(offset => Math.round(change(channelOf(hex, offset), offset)).toString(16).padStart(2, '0')).join('')

/**
 * An image's average colour once filtered, from its own (`sampled`, once read). Measured on photos: Halftone's dark
 * ground takes 18 to 33% off as its dots grow, and the others keep about the average (CMYK print's paper lifts a pale photo a little). In the key colour, the brighter the
 * image, the more of the lighter of the two colours shows.
 */
export function filteredColor(filter: ImageFilter, sampled: string | undefined, keyHex: string, appearance: Appearance) {
  if (filter.colors === 'key') {
    const { ink, back } = filterInk(keyHex, appearance)
    const [dark, light] = appearance === 'dark' ? [back, ink] : [ink, back]
    const bright = sampled ? channels.reduce((sum, offset) => sum + channelOf(sampled, offset), 0) / 765 : 0.5
    return mapChannels(dark, (value, offset) => value + (channelOf(light, offset) - value) * bright)
  }
  if (!sampled || filter.preset !== 'halftone') return sampled
  return mapChannels(sampled, value => value * (0.82 - 0.0015 * filter.amount))
}

export type ImageFilter = V1ImageFilter

/** The two colours a filter in the key colour prints with, calm enough to sit behind widgets. */
export function filterInk(keyHex: string, appearance: Appearance) {
  const key = hexToOklch(keyHex)
  return appearance === 'dark'
    ? { ink: oklchToHex({ l: 0.56, c: Math.min(key.c, 0.1), h: key.h }), back: keyRamp(keyHex, 'dark')[0]! }
    : { ink: oklchToHex({ l: 0.72, c: Math.min(key.c, 0.09), h: key.h }), back: oklchToHex({ l: 0.95, c: 0.02, h: key.h }) }
}

/** Fewer drawn pixels than this from one dot to the next, and the four inks' grids turn into blotches. */
const printDotPixels = 5.5

/**
 * The CMYK print shader's `size` for dots `dot` CSS pixels apart, in an image cropped to fill `box` and drawn at `ratio`
 * pixels to a CSS pixel. The shader counts dots from the top of the image to its bottom, so the same size would be finer on a
 * smaller screen. Dots too fine for the pixels there are become larger.
 */
export function printSize(dot: number, box: ImageSize, image: ImageSize, ratio: number) {
  const height = paintedWidth(box, image, 'fill') * (image.height / image.width)
  const dots = Math.min(400, Math.max(7, height / Math.max(dot, printDotPixels / ratio)))
  // The shader's own count is mix(400, 7, size ^ 0.7).
  return ((400 - dots) / 393) ** (1 / 0.7)
}

/** A CSS gradient of the same colours, for displays without WebGL 2. */
export function shaderFallback(colors: string[]) {
  return `linear-gradient(135deg, ${colors.join(', ')})`
}

type Oklch = { l: number; c: number; h: number }

/** OKLCH to #rrggbb, clamped to sRGB. Shaders take hex colours, not CSS colour functions. */
export function oklchToHex({ l, c, h }: Oklch) {
  const rad = (h * Math.PI) / 180
  const a = c * Math.cos(rad)
  const b = c * Math.sin(rad)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]
  return `#${linear.map(value => {
    const v = Math.min(1, Math.max(0, value))
    const encoded = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
    return Math.round(encoded * 255).toString(16).padStart(2, '0')
  }).join('')}`
}

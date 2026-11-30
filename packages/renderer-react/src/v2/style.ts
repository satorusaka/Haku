import { gridPitch, referenceProfile } from '@haku/contracts'
// The display style system (ADR-027, ADR-028, ADR-031): the display's settings become CSS
// custom properties that every version 2 widget reads. Pure functions, so they are testable in Node.

export type Appearance = 'light' | 'dark'
export type Surface = 'solid' | 'glass'
export type RenderingMode = 'fullColor' | 'tinted'

export type DisplayStyle = {
  appearance: Appearance
  surface: Surface
  rendering: RenderingMode
  /** The display key colour, as #rrggbb. */
  keyColor: string
  /** One multiplier on the radius scale (design direction: parametric display themes). */
  cornerScale: number
  /** Cell size plus gap, in CSS px (gridPitch of the profile). About 77.9 at 100% zoom on the reference profile. */
  cellPitch: number
  lowPower: boolean
}

/** The reference profile's cell pitch (about 77.9 CSS px), so 100% zoom on 800 × 480 renders at scale 1. */
export const referenceCellPitch = gridPitch(referenceProfile)
export const defaultDisplayStyle: DisplayStyle = {
  appearance: 'dark', surface: 'solid', rendering: 'fullColor', keyColor: '#54d8f4', cornerScale: 1, cellPitch: referenceCellPitch, lowPower: false,
}

/** Type roles at 100% zoom, in CSS px. Everything else scales with the cell pitch. */
export const typeRoles = {
  display: { size: 40, weight: 400, mono: true, lineHeight: 1 },
  title: { size: 18, weight: 500, mono: false, lineHeight: 1.2 },
  body: { size: 14, weight: 400, mono: false, lineHeight: 1.35 },
  label: { size: 13, weight: 400, mono: false, lineHeight: 1.1 },
  caption: { size: 11, weight: 450, mono: true, lineHeight: 1 },
} as const
export type TypeRole = keyof typeof typeRoles

type Tokens = Record<'chassis' | 'edge' | 'primary' | 'secondary' | 'tertiary' | 'well' | 'wellText' | 'fill' | 'fillStrong' | 'success' | 'warning' | 'danger', string>

const solid: Record<Appearance, Tokens> = {
  dark: {
    chassis: '#1a1b1e', edge: '#ffffff29', primary: '#fffffff5', secondary: '#ffffffa3', tertiary: '#ffffff66',
    well: '#050506', wellText: '#f5f6f7', fill: '#ffffff14', fillStrong: '#ffffff29', success: '#79d157', warning: '#e8a33d', danger: '#f0647a',
  },
  light: {
    chassis: '#f4f4f2', edge: '#10121433', primary: '#101214', secondary: '#101214a3', tertiary: '#10121466',
    well: '#0d0d0e', wellText: '#f5f6f7', fill: '#1012140f', fillStrong: '#10121421', success: '#397f19', warning: '#9a5b00', danger: '#c0283f',
  },
}
const glassChassis: Record<Appearance, { blurred: string; scrim: string }> = {
  dark: { blurred: '#141518a6', scrim: '#141518e0' },
  light: { blurred: '#ffffff99', scrim: '#f4f4f2eb' },
}

/** The CSS custom properties a display sets on its surface. */
export function styleVariables(style: DisplayStyle): Record<string, string> {
  const k = style.cellPitch / referenceCellPitch
  const px = (value: number) => `${round(value * k)}px`
  const tokens = solid[style.appearance]
  const glass = style.surface === 'glass'
  const vars: Record<string, string> = {
    '--hd2-scale': String(round(k)),
    '--hd2-space': px(4),
    '--hd2-pad': px(8),
    '--hd2-radius': `${round(16 * k * style.cornerScale)}px`,
    '--hd2-radius-inner': `${round(10 * k * style.cornerScale)}px`,
    // Touch targets never drop below 44 CSS px, whatever the zoom.
    '--hd2-touch': `${Math.max(44, round(44 * k))}px`,
    '--hd2-key': style.keyColor,
    '--hd2-accent': style.keyColor,
    // The key colour as text: darkened on light surfaces and lightened on dark ones, so accent text stays readable.
    '--hd2-accent-text': accentText(style.keyColor, style.appearance),
    '--hd2-chassis': glass ? (style.lowPower ? glassChassis[style.appearance].scrim : glassChassis[style.appearance].blurred) : tokens.chassis,
    '--hd2-blur': glass && !style.lowPower ? `blur(${px(20)}) saturate(1.4)` : 'none',
    '--hd2-motion': style.lowPower ? '120ms' : '320ms',
  }
  for (const [name, value] of Object.entries(tokens)) if (name !== 'chassis') vars[`--hd2-${kebab(name)}`] = value
  for (const [role, spec] of Object.entries(typeRoles)) vars[`--hd2-type-${role}`] = px(spec.size)
  return vars
}

// Colour maths: hex ↔ OKLCH, so Tinted can keep an author colour's lightness and take the key's hue.
type Oklch = { l: number; c: number; h: number }

export function hexToOklch(hex: string): Oklch {
  const lin = (offset: number) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = [lin(1), lin(3), lin(5)]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const h = (Math.atan2(B, A) * 180) / Math.PI
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h }
}

export function oklchCss({ l, c, h }: Oklch) {
  return `oklch(${round(l * 100, 1)}% ${round(c, 3)} ${round(h, 1)})`
}

export function accentText(keyHex: string, appearance: Appearance) {
  const key = hexToOklch(keyHex)
  return oklchCss({ ...key, l: appearance === 'light' ? Math.min(key.l, 0.48) : Math.max(key.l, 0.78) })
}

/** Tinted rendering: keep the author colour's lightness, take the key colour's hue and a restrained chroma. */
export function tintColor(authorHex: string, keyHex: string) {
  const author = hexToOklch(authorHex)
  const key = hexToOklch(keyHex)
  return oklchCss({ l: author.l, c: Math.min(key.c, 0.12) * Math.min(1, author.c / 0.04 + 0.35), h: key.h })
}

/** Step `step` of `steps` from a faint fill to `color`, for heatmaps and meters. */
export function rampColor(color: string, step: number, steps: number) {
  const t = steps <= 1 ? 1 : Math.min(1, Math.max(0, step / (steps - 1)))
  if (t === 0) return 'var(--hd2-fill-strong)'
  return `color-mix(in oklch, ${color} ${round(25 + 75 * t)}%, var(--hd2-fill-strong))`
}

/** WCAG relative luminance, to choose readable text over an author background. */
export function isLight(hex: string) {
  const ch = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5) > 0.4
}

function kebab(value: string) {
  return value.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
}
function round(value: number, digits = 2) {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

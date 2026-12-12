import { contrastRatio, gridPitch, referenceProfile } from '@haku/contracts'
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
  /** Night dimming is on (ADR-030): the lit tint drops to a low-lightness version and glows turn off (ADR-032). */
  night?: boolean
  /**
   * Whether the page behind the widgets is light or dark (backdropTone), for bare tiles' text (ADR-032 amendment, bare
   * tiles). Without it bare tiles follow the appearance.
   */
  backdrop?: Appearance
}

/** The reference profile's cell pitch (about 77.9 CSS px), so 100% zoom on 800 × 480 renders at scale 1. */
/**
 * How much larger a squircle corner is drawn than a circular one of the same softness, where the browser supports
 * corner-shape (ADR-032). superellipse(2) at 1.75× the radius cuts about the same area from the corner as a circle.
 * style.css sets the same number in --hd2-corner-boost; Studio's editor outlines use this one.
 */
export const squircleCornerBoost = 1.75

/** Whether this browser draws superellipse corners, so radii take squircleCornerBoost. */
export function supportsSquircleCorners() {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('corner-shape', 'squircle')
}

export const referenceCellPitch = gridPitch(referenceProfile)
export const defaultDisplayStyle: DisplayStyle = {
  appearance: 'dark', surface: 'solid', rendering: 'fullColor', keyColor: '#54d8f4', cornerScale: 1, cellPitch: referenceCellPitch, lowPower: false,
}

/**
 * Type roles at 100% zoom, in CSS px (ADR-032, Haku DS "Widget language v2"). Labels are Geist Mono 11/14; supporting
 * text Geist 13/16; names Geist Medium 16/20 (14/18 in one-row tiles); values Geist Light at 40, 32 or 24.
 * Everything else scales with the cell pitch.
 */
export const typeRoles = {
  display: { size: 40, weight: 100, mono: false, lineHeight: 1.1 },
  title: { size: 16, weight: 500, mono: false, lineHeight: 1.25 },
  body: { size: 14, weight: 400, mono: false, lineHeight: 1.3 },
  label: { size: 13, weight: 400, mono: false, lineHeight: 16 / 13 },
  caption: { size: 11, weight: 400, mono: true, lineHeight: 14 / 11 },
} as const
export type TypeRole = keyof typeof typeRoles
/** The value sizes: large (2×2 and up), medium (steppers and dense tiles), small (one-row and one-column tiles). */
export const valueSizes = { large: 40, medium: 32, small: 24 } as const

type Tokens = Record<'chassis' | 'edge' | 'primary' | 'secondary' | 'tertiary' | 'well' | 'wellText' | 'fill' | 'fillStrong' | 'success' | 'warning' | 'danger' | 'hairline' | 'chipOff', string>

/**
 * Series colours: six accents told apart by hue, for things a widget lists side by side, such as the calendars a
 * Calendar widget combines. They are dot and bar colours, not text colours.
 */
export const seriesColors: Record<Appearance, readonly string[]> = {
  // Each passes 3:1 against its satin finish, as non-text marks need.
  dark: ['#5b9cf5', '#f0806a', '#5fcf9a', '#c58af0', '#eebd4c', '#4fc9d6'],
  light: ['#2f6fd6', '#c84a31', '#1d7f51', '#9450c9', '#93690a', '#127784'],
}

const solid: Record<Appearance, Tokens> = {
  dark: {
    chassis: '#1a1b1e', edge: '#ffffff29', primary: '#fffffff5', secondary: '#ffffffa3', tertiary: '#ffffff7a',
    well: '#050506', wellText: '#f5f6f7', fill: '#ffffff14', fillStrong: '#ffffff1f', success: '#79d157', warning: '#e8a33d', danger: '#f0647a',
    hairline: '#ffffff1a', chipOff: '#ffffff1f',
  },
  light: {
    chassis: '#f4f4f2', edge: '#10121433', primary: '#101214', secondary: '#101214a3', tertiary: '#10121499',
    well: '#dcdcd8', wellText: '#101214', fill: '#1012140f', fillStrong: '#10121426', success: '#397f19', warning: '#9a5b00', danger: '#c0283f',
    hairline: '#1012141a', chipOff: '#1012140f',
  },
}

/**
 * The widget finish (ADR-032), from the Haku DS boards: a satin surface lit from the top with a glass rim, a 1 px top
 * highlight and a soft shadow; Glass is smoked in dark (G1) and frosted in light (G4). `pressed` darkens the surface.
 */
type Finish = { top: string; bottom: string; pressedTop: string; pressedBottom: string; rim: [string, string, string]; highlight: string; shadow: string; shadowLow: string; well: string }
const finishes: Record<Surface, Record<Appearance, Finish>> = {
  solid: {
    dark: {
      top: '#242529', bottom: '#18191c', pressedTop: '#18191c', pressedBottom: '#141517', rim: ['#ffffff2e', '#ffffff08', '#ffffff14'],
      highlight: '#ffffff1f', shadow: '0 3px 8px #00000099', shadowLow: '0 3px 8px #00000099', well: '#050506',
    },
    light: {
      top: '#f3f3f1', bottom: '#e2e2df', pressedTop: '#e3e3e0', pressedBottom: '#d8d8d4', rim: ['#ffffff', '#ffffff40', '#ffffffb3'],
      highlight: '#ffffffe6', shadow: '0 6px 14px -2px #0000001f, 0 1px 2px #00000014', shadowLow: '0 6px 14px -2px #0000001f', well: '#dcdcd8',
    },
  },
  glass: {
    dark: {
      top: '#141518a6', bottom: '#141518a6', pressedTop: '#0b0c0ec7', pressedBottom: '#0b0c0ec7', rim: ['#ffffff40', '#ffffff0a', '#ffffff1f'],
      highlight: '#ffffff14', shadow: '0 4px 12px #00000059', shadowLow: '0 4px 12px #00000059', well: '#00000059',
    },
    light: {
      top: '#ffffffa6', bottom: '#ffffffa6', pressedTop: '#f2f2f0d9', pressedBottom: '#f2f2f0d9', rim: ['#ffffff', '#ffffff80', '#ffffffe6'],
      highlight: '#ffffff80', shadow: '0 6px 14px -2px #0000001a', shadowLow: '0 6px 14px -2px #0000001a', well: '#10121426',
    },
  },
}
/**
 * The disc behind the selected mode chip. chipOff lightens (dark) or darkens (light) the surface by a few percent; the selected
 * disc goes the other way so it reads as pressed in: Solid Dark is the board's #18191c (the satin's foot), Glass Dark the same black
 * over the smoked glass, and light themes the chip-off ink (#101214) at a stronger alpha.
 */
const selectedChip: Record<Surface, Record<Appearance, string>> = {
  solid: { dark: '#18191c', light: '#10121426' },
  glass: { dark: '#0b0c0e99', light: '#10121426' },
}

/** Glass without blur (Low power) needs a denser fill so text stays readable over the wallpaper. */
const glassScrim: Record<Appearance, string> = { dark: '#141518e0', light: '#f4f4f2eb' }

/**
 * The More drawer's parts (HAK-143), from the Haku DS boards: a recessed well, a raised neutral thumb (a choice is not
 * lit; its LED is), and raised select rows. The thumb's bottom is the select row's top, so the two read as one family.
 */
type DrawerParts = Record<'well' | 'thumbTop' | 'thumbBottom' | 'thumbHighlight' | 'raisedTop' | 'raisedBottom' | 'raisedHighlight' | 'ledOff' | 'inset', string>
const drawerParts: Record<Surface, Record<Appearance, DrawerParts>> = {
  solid: {
    dark: { well: '#0d0e10', thumbTop: '#3d3f44', thumbBottom: '#2a2c30', thumbHighlight: '#ffffff38', raisedTop: '#2a2c30', raisedBottom: '#1f2023', raisedHighlight: '#ffffff26', ledOff: '#ffffff29', inset: '#000000b3' },
    light: { well: '#d4d4d0', thumbTop: '#ffffff', thumbBottom: '#f7f7f5', thumbHighlight: '#ffffff', raisedTop: '#f7f7f5', raisedBottom: '#ebebe8', raisedHighlight: '#ffffffe6', ledOff: '#10121426', inset: '#10121433' },
  },
  glass: {
    dark: { well: '#00000059', thumbTop: '#ffffff2e', thumbBottom: '#ffffff1a', thumbHighlight: '#ffffff38', raisedTop: '#ffffff1a', raisedBottom: '#ffffff0d', raisedHighlight: '#ffffff26', ledOff: '#ffffff29', inset: '#00000080' },
    light: { well: '#10121414', thumbTop: '#ffffffe6', thumbBottom: '#ffffffb3', thumbHighlight: '#ffffff', raisedTop: '#ffffffb3', raisedBottom: '#ffffff80', raisedHighlight: '#ffffffcc', ledOff: '#10121426', inset: '#10121426' },
  },
}

/** The CSS custom properties a display sets on its surface. */
export function styleVariables(style: DisplayStyle): Record<string, string> {
  const k = style.cellPitch / referenceCellPitch
  const px = (value: number) => `${round(value * k)}px`
  const tokens = solid[style.appearance]
  const glass = style.surface === 'glass'
  const finish = finishes[style.surface][style.appearance]
  const lit = litColors(style.keyColor, style.appearance, style.night)
  const glows = !style.lowPower && !style.night
  const scrim = glass && style.lowPower ? glassScrim[style.appearance] : undefined
  const vars: Record<string, string> = {
    '--hd2-scale': String(round(k)),
    '--hd2-space': px(4),
    // Content sits 14 px in, 16 px in capsules (ADR-032).
    '--hd2-pad': px(14),
    '--hd2-pad-capsule': px(16),
    '--hd2-radius': `${round(16 * k * style.cornerScale)}px`,
    '--hd2-radius-inner': `${round(10 * k * style.cornerScale)}px`,
    // The radii rounded rectangles draw with: the corner size × the squircle boost, which is 1 unless the browser draws
    // corner-shape (style.css). Set here, beside the radius, so every element that restyles the grid recomputes them.
    '--hd2-corner': `calc(${round(16 * k * style.cornerScale)}px * var(--hd2-corner-boost, 1))`,
    '--hd2-corner-inner': `calc(${round(10 * k * style.cornerScale)}px * var(--hd2-corner-boost, 1))`,
    // The smallest concentric corner: content too far inside its container to resolve one keeps this (style.css).
    '--hd2-corner-min': `calc(${round(4 * k * style.cornerScale)}px * var(--hd2-corner-boost, 1))`,
    // A target aims for one grid cell (1u) and never drops below 44 CSS px, whatever the zoom.
    '--hd2-touch': `${Math.max(44, round(style.cellPitch - 8 * k))}px`,
    '--hd2-cell': `${round(style.cellPitch - 8 * k)}px`,
    '--hd2-icon': px(24),
    '--hd2-chip': px(40),
    '--hd2-chip-icon': px(20),
    '--hd2-key': style.keyColor,
    '--hd2-accent': style.keyColor,
    // The key colour as text: darkened on light surfaces and lightened on dark ones, so accent text stays readable.
    '--hd2-accent-text': accentText(style.keyColor, style.appearance),
    '--hd2-chassis': scrim ?? (glass ? finish.top : tokens.chassis),
    '--hd2-blur': glass && !style.lowPower ? `blur(${px(20)}) saturate(1.4)` : 'none',
    '--hd2-motion': style.lowPower ? '120ms' : '320ms',
    // Finish.
    '--hd2-satin-top': scrim ?? finish.top,
    '--hd2-satin-bottom': scrim ?? finish.bottom,
    '--hd2-pressed-top': finish.pressedTop,
    '--hd2-pressed-bottom': finish.pressedBottom,
    '--hd2-rim': `linear-gradient(to bottom right, ${finish.rim[0]} 0%, ${finish.rim[1]} 45%, ${finish.rim[2]} 100%)`,
    '--hd2-rim-width': '1.5px',
    '--hd2-highlight': finish.highlight,
    // Low power drops the second shadow, the glows and the background blur.
    '--hd2-shadow': style.lowPower ? finish.shadowLow : finish.shadow,
    '--hd2-well': finish.well,
    // Lit: the key colour at mid lightness with derived text and icon colours (OKLCH, every key gets its own lit tile).
    '--hd2-lit-top': glass ? withAlpha(lit.top, 0.92) : lit.top,
    '--hd2-lit-bottom': glass ? withAlpha(lit.bottom, 0.88) : lit.bottom,
    '--hd2-lit-text': lit.text,
    '--hd2-lit-text-secondary': withAlpha(lit.text, 0.7),
    '--hd2-lit-icon': lit.icon,
    '--hd2-lit-rim': style.night ? `linear-gradient(to bottom right, ${finish.rim[0]} 0%, ${finish.rim[1]} 45%, ${finish.rim[2]} 100%)`
      : 'linear-gradient(to bottom right, #ffffff 0%, #ffffff59 45%, #ffffffb3 100%)',
    '--hd2-lit-highlight': style.night ? '#ffffff1f' : '#ffffffb3',
    '--hd2-lit-shadow': !glows ? '0 2px 4px #00000040'
      : style.appearance === 'dark'
        ? `0 0 22px ${withAlpha(lit.glow, glass ? 0.35 : 0.4)}${glass ? '' : ', 0 2px 4px #00000080'}`
        : `0 4px 18px ${withAlpha(lit.glow, 0.35)}${glass ? '' : ', 0 1px 2px #0000001f'}`,
    '--hd2-chip-on': lit.chip,
    // The selected mode's disc (Climate): the chip-off family run the other way, a darker well in the surface. Solid Dark is the board's #18191c.
    '--hd2-chip-selected': selectedChip[style.surface][style.appearance],
    // Levels are edge-lit: a glowing key line over a faint key tint.
    '--hd2-level-edge': lit.edge,
    '--hd2-level-glow': !glows ? 'none' : `0 0 8px ${withAlpha(lit.edge, 0.7)}`,
    '--hd2-level-tint-strong': withAlpha(lit.edge, style.appearance === 'dark' ? 0.18 : 0.24),
    '--hd2-level-tint-faint': withAlpha(lit.edge, style.appearance === 'dark' ? 0.04 : 0.07),
    // A widget's own background (ADR-032): the satin sheen and a glass rim over the author colour; Low power drops the sheen.
    '--hd2-custom-sheen': style.lowPower ? 'linear-gradient(#0000, #0000)' : 'linear-gradient(#ffffff1f, #ffffff00 50%, #0000001f)',
    '--hd2-custom-shadow': style.lowPower ? finish.shadowLow : style.appearance === 'dark' ? '0 4px 12px #00000066' : '0 6px 14px -2px #00000029',
    // Inline ranges (HAK-159): a recess under the groove; the fill, edge and bar come from the content colour in CSS.
    '--hd2-range-groove': style.appearance === 'dark' ? (glass ? finish.well : '#0000003d') : '#10121414',
    '--hd2-range-groove-shadow': style.appearance === 'dark' ? 'inset 0 1px 2px #00000059' : 'inset 0 1px 2px #1012141f',
    '--hd2-range-groove-size': px(14),
    '--hd2-range-groove-size-active': px(18),
    '--hd2-range-bar-size': px(4),
    '--hd2-range-bar-size-active': px(10),
    // The attention tone (ADR-032 amendment): amber for a state worth noticing, such as a garage door left open, a door
    // unlocked or an alarm pending. A tint over the finish with an amber rim, and an amber chip with a dark glyph.
    '--hd2-attention': style.appearance === 'dark' ? '#f2b45a' : '#e09a2c',
    '--hd2-attention-tint': style.appearance === 'dark' ? (style.night ? '#f2b45a1f' : '#f2b45a2e') : '#f5b2473d',
    '--hd2-attention-edge': style.appearance === 'dark' ? '#f2b45a8c' : '#d98f1fa6',
    '--hd2-attention-glyph': '#2b1c05',
    '--hd2-led-glow': !glows ? 'none' : `0 0 6px ${withAlpha(style.keyColor, 0.8)}`,
  }
  for (const [name, value] of Object.entries(tokens)) if (name !== 'chassis' && name !== 'well') vars[`--hd2-${kebab(name)}`] = value
  Object.assign(vars, bareVariables(style.backdrop ?? style.appearance, style.lowPower))
  seriesColors[style.appearance].forEach((value, index) => { vars[`--hd2-series-${index}`] = value })
  for (const [name, value] of Object.entries(drawerParts[style.surface][style.appearance])) vars[`--hd2-drawer-${kebab(name)}`] = value
  for (const [role, spec] of Object.entries(typeRoles)) vars[`--hd2-type-${role}`] = px(spec.size)
  for (const [size, value] of Object.entries(valueSizes)) vars[`--hd2-value-${size}`] = px(value)
  vars['--hd2-type-name-small'] = px(14)
  vars['--hd2-value-weight'] = String(typeRoles.display.weight)
  return vars
}

/**
 * The lit colours for a key (ADR-032), derived in OKLCH so every preset and any custom key gets its own lit tile. Tuned
 * against the Haku Key libraries and the Widget language v2 boards: lit top and bottom at high and mid lightness with
 * restrained chroma, dark lit text, a mid-dark lit icon, and an edge that is the key itself on dark surfaces and a
 * darker key on light ones.
 */
export function litColors(keyHex: string, appearance: Appearance, night = false) {
  const key = hexToOklch(keyHex)
  const at = (l: number, c: number) => oklchToHex({ l, c: Math.min(key.c, c), h: key.h })
  const dark = appearance === 'dark'
  // At night the lit tint is a deep key colour with light text, so a lit tile doesn't glare in a dark room.
  if (night) return { top: at(0.42, 0.07), bottom: at(0.36, 0.08), text: at(0.94, 0.02), icon: at(0.88, 0.07), chip: at(0.42, 0.07), edge: at(0.62, 0.1), glow: at(0.62, 0.1) }
  return {
    top: at(dark ? 0.881 : 0.894, 0.062),
    bottom: at(dark ? 0.811 : 0.822, 0.086),
    text: at(0.2, 0.03),
    icon: at(0.425, 0.1),
    chip: at(0.894, 0.06),
    edge: dark ? keyHex : at(0.67, 0.14),
    glow: dark ? keyHex : at(0.72, 0.12),
  }
}

// A light's warmth as a key colour (ADR-032 amendment, lights): deep amber at 2000 K, amber at 2700 K, through a
// neutral white near 4500 K to a cool blue at 6500 K. Interpolated in OKLCH; litColors then restrains the chroma, so
// a lit tile reads as warm or cool white rather than a colour.
const warmthStops: [number, Oklch][] = [
  [2000, { l: 0.74, c: 0.16, h: 58 }],
  [2700, { l: 0.8, c: 0.14, h: 70 }],
  [3500, { l: 0.86, c: 0.09, h: 80 }],
  [4500, { l: 0.92, c: 0.015, h: 95 }],
  [5500, { l: 0.88, c: 0.035, h: 235 }],
  [6500, { l: 0.8, c: 0.08, h: 248 }],
]

/** The key colour for a colour temperature in kelvin, clamped to 2000-6500 K. */
export function warmthColor(kelvin: number) {
  const k = Math.min(6500, Math.max(2000, kelvin))
  const upper = warmthStops.findIndex(([at]) => at >= k)
  if (upper <= 0) return oklchToHex(warmthStops[0]![1])
  const [k0, a] = warmthStops[upper - 1]!
  const [k1, b] = warmthStops[upper]!
  const t = (k - k0) / (k1 - k0)
  return oklchToHex({ l: a.l + (b.l - a.l) * t, c: a.c + (b.c - a.c) * t, h: a.h + (b.h - a.h) * t })
}

/**
 * A bare tile's text colours (ADR-032 amendment, bare tiles): the solid text colours of the backdrop's tone, and a soft
 * halo of the opposite tone under the text for busy patches of an image. Low power keeps one layer of it.
 */
export function bareVariables(tone: Appearance, lowPower: boolean): Record<string, string> {
  const text = solid[tone]
  const halo = tone === 'dark'
    ? (lowPower ? '0 1px 3px #00000080' : '0 1px 2px #00000066, 0 0 12px #00000059')
    : (lowPower ? '0 1px 3px #ffffff99' : '0 1px 2px #ffffff80, 0 0 12px #ffffff73')
  return {
    '--hd2-bare-primary': text.primary, '--hd2-bare-secondary': text.secondary, '--hd2-bare-tertiary': text.tertiary,
    '--hd2-bare-halo': halo, '--hd2-bare-halo-color': tone === 'dark' ? '#00000099' : '#ffffffb3',
  }
}

/** A CSS gradient from `min` to `max` kelvin along `direction`, for a warmth track. */
export function warmthGradient(min: number, max: number, direction = 'to right') {
  const stops = [0, 0.25, 0.5, 0.75, 1].map(t => `${warmthColor(min + (max - min) * t)} ${t * 100}%`)
  return `linear-gradient(${direction}, ${stops.join(', ')})`
}

/** The lit CSS custom properties for a key, so one tile can take a lit colour of its own (a light's warmth). */
export function litVariables(keyHex: string, style: Pick<DisplayStyle, 'appearance' | 'surface' | 'lowPower' | 'night'>): Record<string, string> {
  const lit = litColors(keyHex, style.appearance, style.night)
  const glass = style.surface === 'glass'
  const glows = !style.lowPower && !style.night
  return {
    '--hd2-lit-top': glass ? withAlpha(lit.top, 0.92) : lit.top,
    '--hd2-lit-bottom': glass ? withAlpha(lit.bottom, 0.88) : lit.bottom,
    '--hd2-lit-text': lit.text,
    '--hd2-lit-text-secondary': withAlpha(lit.text, 0.7),
    '--hd2-lit-icon': lit.icon,
    '--hd2-lit-shadow': !glows ? '0 2px 4px #00000040'
      : style.appearance === 'dark'
        ? `0 0 22px ${withAlpha(lit.glow, glass ? 0.35 : 0.4)}${glass ? '' : ', 0 2px 4px #00000080'}`
        : `0 4px 18px ${withAlpha(lit.glow, 0.35)}${glass ? '' : ', 0 1px 2px #0000001f'}`,
    '--hd2-chip-on': lit.chip,
    '--hd2-level-edge': lit.edge,
    '--hd2-level-glow': !glows ? 'none' : `0 0 8px ${withAlpha(lit.edge, 0.7)}`,
    '--hd2-level-tint-strong': withAlpha(lit.edge, style.appearance === 'dark' ? 0.18 : 0.24),
    '--hd2-level-tint-faint': withAlpha(lit.edge, style.appearance === 'dark' ? 0.04 : 0.07),
  }
}

/**
 * An author background clamped to mid brightness (ADR-032), so white text passes 4.5:1 and the tile sits on both
 * themes. The hue is the author's. Tuned against the Sketch "Custom widget backgrounds" board, whose sunny blue and
 * brand violet sit a little past ADR-032's first guess (L 0.40 to 0.52, C up to 0.10): lightness 0.40 to 0.56 and
 * chroma up to 0.13, then darkened until white text passes.
 */
export function clampBackground(hex: string) {
  const { l, c, h } = hexToOklch(hex)
  let lightness = Math.min(0.56, Math.max(0.4, l))
  let out = oklchToHex({ l: lightness, c: Math.min(0.13, c), h })
  while (contrastRatio('#ffffff', out) < 4.5 && lightness > 0.4) {
    lightness -= 0.005
    out = oklchToHex({ l: lightness, c: Math.min(0.13, c), h })
  }
  return out
}

/**
 * The tone a tile takes from album artwork (ADR-032): the artwork's average colour, darker and quieter, so the cover
 * stays the brightest thing on the tile. Tuned against the board's slate and olive Media tiles (OKLCH L about 0.41,
 * chroma under 0.03): lightness × 0.8 within 0.36 to 0.44, chroma × 0.65 up to 0.06. clampBackground runs after.
 */
export function artworkTone(hex: string) {
  const { l, c, h } = hexToOklch(hex)
  return oklchToHex({ l: Math.min(0.44, Math.max(0.36, l * 0.8)), c: Math.min(0.06, c * 0.65), h })
}

/** #rrggbb plus an alpha, as #rrggbbaa. */
export function withAlpha(hex: string, alpha: number) {
  return hex.slice(0, 7) + Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0')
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

/** An OKLCH colour as #rrggbb, reducing chroma until it fits sRGB so the hue holds. */
export function oklchToHex({ l, c, h }: Oklch): string {
  const toRgb = (chroma: number) => {
    const a = chroma * Math.cos((h * Math.PI) / 180), b = chroma * Math.sin((h * Math.PI) / 180)
    const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
      4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
      -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
      -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
    ]
  }
  let low = 0, high = c
  let rgb = toRgb(c)
  if (rgb.some(v => v < -1e-4 || v > 1 + 1e-4)) {
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2
      if (toRgb(mid).some(v => v < -1e-4 || v > 1 + 1e-4)) high = mid
      else low = mid
    }
    rgb = toRgb(low)
  }
  const encode = (v: number) => {
    const x = Math.min(1, Math.max(0, v))
    const e = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
    return Math.round(e * 255).toString(16).padStart(2, '0')
  }
  return '#' + rgb.map(encode).join('')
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

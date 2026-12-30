// Colour maths shared by widgets and the Studio preview: hex ↔ OKLCH.
export type Oklch = { l: number; c: number; h: number }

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

/**
 * The key colour as the display theme draws it. On a light surface a bright key (the default cyan) reads at about 1.3:1,
 * so light themes take it down to OKLCH lightness 0.48, keeping its hue; v2 does the same for accent text. Dark keys
 * and dark themes keep the colour as chosen. Anything that is not #rrggbb is left alone.
 */
export function themedKey(keyHex: string, theme: 'light' | 'dark') {
  if (theme !== 'light' || !/^#[0-9a-f]{6}$/i.test(keyHex)) return keyHex
  const key = hexToOklch(keyHex)
  return key.l <= LIGHT_KEY_LIGHTNESS ? keyHex : oklchToHex({ ...key, l: LIGHT_KEY_LIGHTNESS })
}
export const LIGHT_KEY_LIGHTNESS = 0.48

/** The key colour beside white text on a shaded page background: a pale tint of its hue, which reads where the key itself would sink in. */
export function paleKey(keyHex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(keyHex)) return keyHex
  const key = hexToOklch(keyHex)
  return oklchToHex({ ...key, l: Math.max(key.l, 0.9), c: Math.min(key.c, 0.07) })
}

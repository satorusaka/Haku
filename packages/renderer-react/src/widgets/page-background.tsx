import { useEffect, useMemo, useRef, useState } from 'react'
import { mappedTint, type WidgetManifest, type WidgetShaderBackground } from '@haku/contracts/widgets'
import { DisplayBackground, PhotoLayers } from '../display/background.tsx'
import { keyRamp } from '../display/background.ts'
import { tuneForWhite, useImagePalette } from '../display/image-color.ts'
import { StyleContext, useDisplayStyle } from '../display/surface.tsx'
import { environment, layoutFor, read, type Scope, type WidgetEnvironment, type WidgetResource, type WidgetProps } from './model.ts'
import type { WidgetPhoto } from './photo.ts'

/**
 * What a Full Page widget asks for behind it (doc 35, HAK-569), with its colours' sources read from its reports: the
 * plain theme canvas, a shader, or the photo it shows. The host draws it in the page background's place.
 */
export type WidgetBackground =
  | { type: 'theme' }
  | { type: 'shader'; shader: WidgetShaderBackground; /** The image its colours come from. */ image?: string; /** The one colour they ramp from. */ seed?: string }
  | { type: 'photo'; photo: WidgetPhoto }

/** The background a Full Page widget brings, or undefined when it shows the page's (or the display's) own. */
export function widgetBackground({ manifest, env, resources, settings, photo, resolveAsset }: {
  manifest: WidgetManifest
  /** The screen it fills: it picks the layout, as for the widget itself. */
  env?: Partial<Pick<WidgetEnvironment, 'width' | 'height' | 'zoom' | 'orientation'>>
  resources: Record<string, WidgetResource>
  settings?: Record<string, unknown>
  photo?: WidgetPhoto
  resolveAsset?: WidgetProps['resolveAsset']
}): WidgetBackground | undefined {
  const { orientation, pageSize } = environment('page', env)
  const layout = layoutFor(manifest, 'page', orientation, pageSize)
  if (!layout) return undefined
  if (photo && layout.artwork?.fill === 'image' && layout.artwork.image.ref.startsWith('$photo.')) return { type: 'photo', photo }
  if (layout.background === 'theme') return { type: 'theme' }
  if (typeof layout.background !== 'object') return undefined
  const shader = layout.background
  if (!shader.colors || Array.isArray(shader.colors)) return { type: 'shader', shader }
  const scope: Scope = {
    ...Object.fromEntries(Object.keys(manifest.inputs).map(alias =>
      [alias, resources[alias]?.availability === 'unavailable' ? undefined : resources[alias]?.report])),
    $settings: Object.fromEntries(Object.entries(manifest.settings).map(([name, setting]) => [name, settings?.[name] ?? setting.default])),
  }
  if ('image' in shader.colors) {
    const source = read(shader.colors.image, scope)
    const image = typeof source === 'string' && source ? resolveAsset?.(source) : undefined
    return { type: 'shader', shader, ...(image ? { image } : {}) }
  }
  const value = read(shader.colors.color, scope)
  const seed = shader.colors.map ? mappedTint(shader.colors.map, value) : typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined
  return { type: 'shader', shader, ...(seed ? { seed } : {}) }
}

/** The plain theme canvas (doc 35), for faces that must read at once. */
const themeCanvas = { dark: '#0b0c0e', light: '#f9fafb' }

/** Draws a Full Page widget's background over its whole box, always opaque, in the surrounding display style. */
export function WidgetBackgroundLayer({ background, paused, still }: {
  background: WidgetBackground
  /** Holds a shader on its frame while the page moves or is off screen. */
  paused?: boolean
  /** A picture of a shader while true, for previews (see DisplayBackground). */
  still?: boolean
}) {
  const style = useDisplayStyle()
  return <div className="hd-background" aria-hidden="true" data-widget-background={background.type}
    style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', backgroundColor: themeCanvas[background.type === 'theme' ? style.appearance : 'dark'] }}>
    {background.type === 'shader' ? <WidgetShader background={background} paused={paused} still={still} />
      : background.type === 'photo' ? <PhotoLayers photo={background.photo} cut={style.lowPower} /> : null}
  </div>
}

/**
 * Doc 35 (HAK-382): a shader in the widget's colours: its own, an image's palette, or one colour's ramp, all tuned for
 * white text. A new palette (the next song) blends from the old one on the same canvas, so there is one WebGL context
 * and nothing flashes while a second one starts.
 */
function WidgetShader({ background: { shader, image, seed }, paused, still }: { background: Extract<WidgetBackground, { type: 'shader' }>; paused?: boolean; still?: boolean }) {
  const style = useDisplayStyle()
  const sampled = useImagePalette(image)
  // While the next artwork's palette is read (a song change), the previous one stays rather than flashing the key ramp.
  const kept = useRef<string[] | undefined>(undefined)
  if (sampled || !image) kept.current = sampled
  const palette = sampled ?? (image ? kept.current : undefined)
  // HAK-461: one colour (a value's, or the host's for it) ramps into shades the same way the key colour does.
  const colors = Array.isArray(shader.colors) ? shader.colors : palette ?? tuneForWhite(keyRamp(seed ?? style.keyColor, 'dark'))
  const shown = useColorBlend(colors, style.lowPower ? 0 : 900)
  // The content on it draws in the dark theme, so the shader does too.
  const dark = useMemo(() => ({ ...style, appearance: 'dark' as const }), [style])
  return <StyleContext.Provider value={dark}>
    <DisplayBackground background={{ type: 'shader', preset: shader.preset, colors: shown, speed: shader.speed ?? 1 }} screenCssPx={{ width: 0, height: 0 }} paused={paused} still={still} />
  </StyleContext.Provider>
}

const hexChannels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const mixHex = (a: string, b: string, t: number) => /^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b)
  ? '#' + hexChannels(a).map((v, i) => Math.round(v + (hexChannels(b)[i]! - v) * t).toString(16).padStart(2, '0')).join('') : t < .5 ? a : b

/** Colours that ease from the ones shown to `target` over `ms` (none at 0), about 30 times a second. */
function useColorBlend(target: string[], ms: number) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  current.current = shown
  const id = target.join(',')
  useEffect(() => {
    const from = current.current
    if (!ms || from.join(',') === id) { setShown(target); return }
    const start = performance.now()
    let frame = 0, last = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
      if (k === 1 || now - last >= 33) {
        last = now
        const eased = 1 - Math.pow(1 - k, 3)
        setShown(target.map((color, i) => mixHex(from[i % from.length]!, color, eased)))
      }
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [id, ms])
  return shown
}

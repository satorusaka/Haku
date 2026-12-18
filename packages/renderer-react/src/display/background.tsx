import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import type { V1Background } from '@haku/contracts'
import { backdropTone, coverSize, type ImageSize, shaderAnimates, shaderColors, shaderFallback, type ShaderBackground } from './background.ts'
import type { Appearance, DisplayStyle } from './style.ts'
import { useImageColor } from './image-color.ts'
import { useDisplayStyle } from './surface.tsx'

/**
 * Where the host loads an image from, for a screen of `size` device pixels: the runtime route on a display, the Studio
 * route in Studio.
 */
export type BackgroundImageUrl = (imageId: string, size: ImageSize) => string

/**
 * A page background behind the widgets (ADR-005, HAK-127): a colour, an uploaded image or a Paper shader. Without a
 * way to load images, or without WebGL 2, it falls back to the canvas colour or a gradient of the shader's colours.
 */
export function DisplayBackground({ background, screenCssPx, imageUrl, paused }: {
  background: V1Background | null | undefined
  /** The screen size, to choose an image rendition. */
  screenCssPx: ImageSize
  imageUrl?: BackgroundImageUrl
  /** Holds a shader on the frame it shows, for a page that is moving or off screen; it resumes from there. */
  paused?: boolean
}) {
  if (!background) return null
  if (background.type === 'solid') return <div className="hd-background" style={{ backgroundColor: background.color }} />
  if (background.type === 'image') return <ImageBackground background={background} screenCssPx={screenCssPx} imageUrl={imageUrl} />
  return <ShaderLayer background={background} paused={paused} />
}

/**
 * Whether a page background is light or dark behind bare tiles (ADR-032 amendment, bare tiles). An image is read at the
 * smallest rendition for its average colour (the same sampler as album artwork).
 */
export function useBackdropTone(background: V1Background | null | undefined, imageUrl: BackgroundImageUrl | undefined,
  style: Pick<DisplayStyle, 'appearance' | 'keyColor'>): Appearance {
  const src = background?.type === 'image' ? imageUrl?.(background.imageId, { width: 640, height: 0 }) : undefined
  const sampled = useImageColor(src || undefined)
  return backdropTone(background, style.appearance, style.keyColor, sampled)
}

function ImageBackground({ background, screenCssPx, imageUrl }: {
  background: Extract<V1Background, { type: 'image' }>; screenCssPx: ImageSize; imageUrl?: BackgroundImageUrl
}) {
  const { lowPower } = useDisplayStyle()
  const src = imageUrl?.(background.imageId, coverSize(screenCssPx, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, lowPower))
  const [failed, setFailed] = useState<string | null>(null)
  return <div className="hd-background" data-background="image">
    {src && failed !== src && <img alt="" src={src} decoding="async" draggable={false} onError={() => setFailed(src)} style={{
      objectFit: background.fit === 'fill' ? 'cover' : 'contain',
      objectPosition: `${background.focus.x * 100}% ${background.focus.y * 100}%`,
    }} />}
    {background.dim > 0 && <div className="hd-background-dim" style={{ opacity: background.dim / 100 }} />}
  </div>
}

let webGl2: boolean | undefined
function supportsWebGl2() {
  if (webGl2 === undefined) {
    try {
      webGl2 = typeof document !== 'undefined' && !!document.createElement('canvas').getContext('webgl2')
    } catch {
      webGl2 = false
    }
  }
  return webGl2
}

function useReducedMotion() {
  const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  const [reduced, setReduced] = useState(query?.matches ?? false)
  useEffect(() => {
    if (!query) return
    const changed = () => setReduced(query.matches)
    query.addEventListener('change', changed)
    return () => query.removeEventListener('change', changed)
  }, [query?.media])
  return reduced
}

// Paper Shaders load only on a display that shows one.
const ShaderCanvas = lazy(() => import('./shader-canvas.tsx'))

function ShaderLayer({ background, paused }: { background: ShaderBackground; paused?: boolean }) {
  const style = useDisplayStyle()
  const reducedMotion = useReducedMotion()
  const colors = shaderColors(background, style.keyColor, style.appearance)
  const fallback = <div className="hd-background" data-background="shader-fallback" style={{ backgroundImage: shaderFallback(colors) }} />
  if (!supportsWebGl2()) return fallback
  return <ShaderBoundary fallback={fallback}><Suspense fallback={fallback}>
    <ShaderCanvas background={background} colors={colors} animates={shaderAnimates(background, style.lowPower, reducedMotion)} paused={paused}
      back={style.appearance === 'dark' ? '#050506' : '#f4f4f2'} lowPower={style.lowPower} />
  </Suspense></ShaderBoundary>
}

class ShaderBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

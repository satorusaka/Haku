import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { v1ImageBlurSigma, type V1Background } from '@haku/contracts'
import { backdropTone, coverSize, type ImageFilter, type ImageSize, keyRamp, paintedWidth, shaderAnimates, shaderColors, shaderFallback, type ShaderBackground } from './background.ts'
import type { Backdrop, DisplayStyle } from './style.ts'
import type { FilteredImageProps, FilteredPhotoProps } from './image-filter.tsx'
import { useImageColor } from './image-color.ts'
import { useDisplayStyle } from './surface.tsx'

/**
 * Where the host loads an image from, for a screen of `size` device pixels: the runtime route on a display, the Studio
 * route in Studio. A `blur` above 0 asks the server for its blurred copy.
 */
export type BackgroundImageUrl = (imageId: string, size: ImageSize, blur?: number) => string
/** The photo a Photos background shows now, and the point of it to keep in view. */
export type BackgroundPhoto = {
  /** With a filter, the blurred copy, since the filter goes over the blur. */
  src: string; focus?: { x: number; y: number }
  /** A display playing its photos: the copy at `src` has its blur already, and a new photo fades in over the last. */
  playing?: boolean
  /** Someone tapped for this photo, so it fades in quickly. */
  quick?: boolean
  takenAt?: string; place?: string; album?: string
}

/**
 * A page background behind the widgets (ADR-005, HAK-127): a colour, an uploaded image or a Paper shader. Without a
 * way to load images it falls back to the canvas colour. A shader lies on a gradient of its colours, which shows on its
 * own without WebGL 2, so what is beneath never shows through.
 */
export function DisplayBackground({ background, screenCssPx, imageUrl, photo, paused, still, blurInBrowser }: {
  background: V1Background | null | undefined
  /** The screen size, to choose an image rendition. */
  screenCssPx: ImageSize
  imageUrl?: BackgroundImageUrl
  /** What a Photos background shows; the key colour until there is one. */
  photo?: BackgroundPhoto
  /** Holds a shader on the frame it shows, for a page that is moving or off screen; it resumes from there. */
  paused?: boolean
  /**
   * For previews, where many pages show at once: `true` shows a picture of the shader instead of the shader, one for
   * every page that has the same (HAK-700). `false` runs the shader, ready to become a picture.
   */
  still?: boolean
  /**
   * Blurs an image background with CSS instead of loading the server's blurred copy: for Studio, so a blur shows the
   * moment it changes. A display loads the copy, since a live blur over the whole screen is heavy on a Raspberry Pi.
   */
  blurInBrowser?: boolean
}) {
  if (!background) return null
  if (background.type === 'solid') return <div className="hd-background" style={{ backgroundColor: background.color }} />
  if (background.type === 'image') return <ImageBackground background={background} screenCssPx={screenCssPx} imageUrl={imageUrl} blurInBrowser={blurInBrowser} />
  if (background.type === 'photos') return photo?.playing
    ? <PlayingPhotos photo={photo} filter={background.filter} dim={background.dim} />
    : photo ? <Picture kind="photos" src={photo.src} fit="fill" focus={photo.focus ?? { x: 0.5, y: 0.5 }} filter={background.filter} dim={background.dim} blur={background.filter ? 0 : background.blur} screenCssPx={screenCssPx} />
    : <KeyColorBackground dim={background.dim} />
  return <ShaderLayer background={background} paused={paused} still={still} />
}

/** How long a photo's fade can take before the one under it goes anyway: the CSS transition's 1.2 s and some room. */
const photoFadeMs = 1500

function PlayingPhotos({ photo, filter, dim }: { photo: BackgroundPhoto; filter?: ImageFilter; dim: number }) {
  const { lowPower, keyColor, appearance } = useDisplayStyle()
  const plain = <PhotoLayers photo={photo} cut={lowPower} />
  return <div className="hd-background" data-background="photos">
    {filter ? <PhotoFilterLayer {...{ photo, filter, keyColor, appearance, lowPower }} plain={plain}>
      {shown => shown ? <PhotoLayers photo={shown} cut={lowPower} />
        : <div style={{ position: 'absolute', inset: 0, backgroundImage: shaderFallback(keyRamp(keyColor, appearance)) }} />}
    </PhotoFilterLayer> : plain}
    {dim > 0 && <div className="hd-background-dim" style={{ opacity: dim / 100 }} />}
  </div>
}

/**
 * Photos one after another, cropped to fill their box. A new one is laid over the last, decoded, and only then faded in
 * on the compositor, so nothing flashes and a busy page doesn't stall it. With `cut` (Low power) it replaces the last.
 */
export function PhotoLayers({ photo, cut }: { photo: Pick<BackgroundPhoto, 'src' | 'focus' | 'quick'>; cut: boolean }) {
  const [layers, setLayers] = useState([photo])
  const [ready, setReady] = useState<string>()
  const top = layers.at(-1)!
  if (top.src !== photo.src) setLayers([...layers.filter(layer => layer.src !== photo.src).slice(-1), photo])
  const fading = layers.length > 1 && ready === top.src
  const done = () => setLayers(current => current.slice(-1))
  useEffect(() => {
    if (!fading) return
    if (cut) { done(); return }
    const timer = setTimeout(done, photoFadeMs)
    return () => clearTimeout(timer)
  }, [fading, cut, top.src])
  return <>
    {layers.map((layer, index) => <img key={layer.src} alt="" src={layer.src} draggable={false} data-quick={layer.quick || undefined}
      data-entering={index > 0 ? (fading ? 'shown' : 'waiting') : undefined}
      onLoad={event => {
        const show = () => setReady(layer.src)
        event.currentTarget.decode().then(show, show)
      }}
      onTransitionEnd={index > 0 ? done : undefined}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${(layer.focus?.x ?? 0.5) * 100}% ${(layer.focus?.y ?? 0.5) * 100}%` }} />)}
  </>
}

function KeyColorBackground({ dim }: { dim: number }) {
  const { keyColor, appearance } = useDisplayStyle()
  return <div className="hd-background" data-background="photos" style={{ backgroundImage: shaderFallback(keyRamp(keyColor, appearance)) }}>
    {dim > 0 && <div className="hd-background-dim" style={{ opacity: dim / 100 }} />}
  </div>
}

/**
 * What a page background is behind bare tiles (ADR-032 amendment, bare tiles). An image is read at the
 * smallest rendition for its average colour (the same sampler as album artwork).
 */
export function useBackdropTone(background: V1Background | null | undefined, imageUrl: BackgroundImageUrl | undefined,
  style: Pick<DisplayStyle, 'appearance' | 'keyColor'>, photo?: BackgroundPhoto): Backdrop {
  const src = background?.type === 'image' ? imageUrl?.(background.imageId, { width: 640, height: 0 }) : background?.type === 'photos' ? photo?.src : undefined
  const sampled = useImageColor(src || undefined)
  return backdropTone(background, style.appearance, style.keyColor, sampled)
}

/**
 * Darkens a light page background by a quarter, for the white text of bare tiles and Full Pages on it (HAK-827). The
 * host draws it over the background of a page that shows such text (`showsTextOnBackground`), and only there.
 */
export function BackgroundShade({ background, imageUrl, photo }: {
  background: V1Background | null | undefined; imageUrl?: BackgroundImageUrl; photo?: BackgroundPhoto
}) {
  const shaded = useBackdropTone(background, imageUrl, useDisplayStyle(), photo) === 'shaded'
  return <div className="hd-background-shade" data-shaded={shaded || undefined} />
}

function ImageBackground({ background, screenCssPx, imageUrl, blurInBrowser }: {
  background: Extract<V1Background, { type: 'image' }>; screenCssPx: ImageSize; imageUrl?: BackgroundImageUrl; blurInBrowser?: boolean
}) {
  const { lowPower } = useDisplayStyle()
  const { filter } = background
  // A filter goes over the blur, so Studio too loads the blurred copy for one.
  const blur = background.blur, cssBlur = blurInBrowser && !filter ? blur : 0
  const size = coverSize(screenCssPx, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, lowPower)
  return <Picture kind="image" src={imageUrl?.(background.imageId, size, blur - cssBlur)} fit={background.fit} focus={background.focus}
    filter={filter} dim={background.dim} blur={cssBlur} screenCssPx={screenCssPx} />
}

/** An image over the whole screen, with a CSS blur when `blur` is above 0, or with a filter. */
function Picture({ kind, src, fit, focus, filter, dim, blur, screenCssPx }: {
  kind: 'image' | 'photos'; src: string | undefined; fit: 'fill' | 'fit'; focus: { x: number; y: number }; filter?: ImageFilter; dim: number; blur: number; screenCssPx: ImageSize
}) {
  const { keyColor, appearance, lowPower } = useDisplayStyle()
  const [failed, setFailed] = useState<string | null>(null)
  const [natural, setNatural] = useState<ImageSize | null>(null)
  const placed = {
    objectFit: fit === 'fill' ? 'cover' : 'contain',
    objectPosition: `${focus.x * 100}% ${focus.y * 100}%`,
  } as const
  const sigma = blur > 0 && natural ? v1ImageBlurSigma(blur, paintedWidth(screenCssPx, natural, fit)) : 0
  const plain = src && failed !== src && <>
    {/* A CSS blur fades to transparent at the image's edges. A copy scaled past them sits behind, so the edges keep
        their colour as the server's copy does. */}
    {sigma > 0 && <img alt="" aria-hidden src={src} decoding="async" draggable={false}
      style={{ ...placed, position: 'absolute', inset: 0, filter: `blur(${sigma}px)`, transform: `scale(${1 + (6 * sigma) / Math.max(1, Math.min(screenCssPx.width, screenCssPx.height))})` }} />}
    <img alt="" src={src} decoding="async" draggable={false} onError={() => setFailed(src)}
      onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
      style={{ ...placed, position: 'relative', filter: sigma > 0 ? `blur(${sigma}px)` : undefined }} />
  </>
  return <div className="hd-background" data-background={kind}>
    {src && filter ? <ImageFilterLayer {...{ src, filter, fit, focus, keyColor, appearance, lowPower }}>{plain}</ImageFilterLayer> : plain}
    {dim > 0 && <div className="hd-background-dim" style={{ opacity: dim / 100 }} />}
  </div>
}

/** An image drawn through a filter (HAK-838), or `children`, the plain image, where that can't be done. Fills its positioned parent. */
export function ImageFilterLayer({ children, ...image }: FilteredImageProps & { children: ReactNode }) {
  if (!supportsWebGl2()) return children
  return <ShaderBoundary instead={children}><Suspense fallback={null}><FilteredImage {...image}>{children}</FilteredImage></Suspense></ShaderBoundary>
}

/** Photos drawn through a filter before they show (HAK-839), or `plain` where that can't be done. */
function PhotoFilterLayer({ plain, ...photo }: FilteredPhotoProps & { plain: ReactNode }) {
  if (!supportsWebGl2()) return plain
  return <ShaderBoundary instead={plain}><Suspense fallback={photo.children(undefined)}><FilteredPhoto {...photo} /></Suspense></ShaderBoundary>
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

const ShaderStill = lazy(() => import('./shader-still.tsx'))
const FilteredImage = lazy(() => import('./image-filter.tsx'))
const FilteredPhoto = lazy(() => import('./image-filter.tsx').then(module => ({ default: module.FilteredPhoto })))

function ShaderLayer({ background, paused, still }: { background: ShaderBackground; paused?: boolean; still?: boolean }) {
  const style = useDisplayStyle()
  const reducedMotion = useReducedMotion()
  const colors = shaderColors(background, style.keyColor, style.appearance)
  // Always there: an animation that hasn't started, fails or loses its canvas still shows its colours, never what is behind.
  const gradient = <div className="hd-background" data-background="shader-gradient" style={{ position: 'absolute', inset: 0, backgroundImage: shaderFallback(colors) }} />
  if (!supportsWebGl2()) return gradient
  const shader = {
    background, colors, animates: shaderAnimates(background, style.lowPower, reducedMotion),
    back: style.appearance === 'dark' ? '#050506' : '#f4f4f2', lowPower: style.lowPower,
  }
  return <>{gradient}<ShaderBoundary><Suspense fallback={null}>
    {still === undefined ? <ShaderCanvas {...shader} paused={paused} /> : <ShaderStill {...shader} moving={!still} />}
  </Suspense></ShaderBoundary></>
}

class ShaderBoundary extends Component<{ children: ReactNode; instead?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.instead ?? null : this.props.children
  }
}

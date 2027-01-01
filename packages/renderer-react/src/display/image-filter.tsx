import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FlutedGlass, HalftoneCmyk, HalftoneDots, ImageDithering, PaperTexture } from '@paper-design/shaders-react'
import { filterInk, paintedWidth, printSize, type ImageFilter, type ImageSize } from './background.ts'
import type { Appearance } from './style.ts'
import { DrawOnce, fill, useBoxSize, usePicture } from './still-picture.tsx'
import { createStills } from './stills.ts'

export type FilteredImageProps = {
  src: string
  filter: ImageFilter
  fit: 'fill' | 'fit'
  focus: { x: number; y: number }
  keyColor: string
  appearance: Appearance
  lowPower: boolean
  /** A small preview in Studio's settings: Dither's pixels are as large as on a screen `previewScreen` wide, so they can be seen. */
  preview?: boolean
}

const previewScreen = 640
// Object URLs, not data URLs: a filtered screen is a megabyte or more, and encoding it doesn't hold up the page.
const stills = createStills(24, picture => URL.revokeObjectURL(picture))

/**
 * An image with a filter (HAK-838), over its positioned parent. The filter is drawn once, then kept as a picture, so it costs a
 * display nothing while it shows. `children`, the plain image, shows when the filter can't be drawn.
 */
export default function FilteredImage({ children, ...props }: FilteredImageProps & { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const size = useBoxSize(box)
  const { src, filter, fit, focus, keyColor, appearance, lowPower, preview } = props
  // The key colour and appearance only count for a filter that prints with them.
  const inked = filter.colors === 'key' ? [keyColor, appearance] : null
  const { picture, failed, draws, drawn } = usePicture(stills, parseInt(size) > 0
    ? JSON.stringify([src, filter, fit, focus, inked, lowPower, preview, size, devicePixelRatio]) : undefined)
  return <div ref={box} data-image-filter={failed ? 'failed' : picture !== undefined ? 'drawn' : 'drawing'} style={fill}>
    {failed ? children : picture !== undefined && <img alt="" src={picture} decoding="sync" draggable={false}
      style={{ ...fill, width: '100%', height: '100%', objectFit: fit === 'fill' ? 'fill' : 'contain', objectPosition: `${focus.x * 100}% ${focus.y * 100}%` }} />}
    {draws && <DrawOnce key={drawn.key} take={pictureOf} onDrawn={drawn.done}>
      <Loaded src={src} onError={() => drawn.done(undefined)}>{image => {
        const rect = fit === 'fit' ? fitted(boxOf(size), image, focus) : undefined
        return <div style={rect ?? fill}><Filter {...props} image={image} box={rect ?? boxOf(size)} /></div>
      }}</Loaded>
    </DrawOnce>}
  </div>
}

export type FilteredPhotoProps = Pick<FilteredImageProps, 'filter' | 'keyColor' | 'appearance' | 'lowPower'> & {
  photo: Photo
  /** Draws what to show now: the last photo's picture until the next one's is there, and nothing before the first. */
  children: (shown: Photo | undefined) => ReactNode
}
type Photo = { src: string; focus?: { x: number; y: number }; quick?: boolean }

// A slideshow seldom comes back to a photo soon, so it keeps few: enough for the pages beside the one that shows.
const photoStills = createStills(6, picture => URL.revokeObjectURL(picture))

/**
 * A playing photo with a filter (HAK-839). A new photo is drawn out of sight and handed on as a picture, so it can fade in over
 * the last like a plain one. A photo whose filter can't be drawn is handed on as it is.
 */
export function FilteredPhoto({ photo, filter, keyColor, appearance, lowPower, children }: FilteredPhotoProps) {
  const box = useRef<HTMLDivElement>(null)
  const size = useBoxSize(box)
  const focus = photo.focus ?? { x: 0.5, y: 0.5 }
  const inked = filter.colors === 'key' ? [keyColor, appearance] : null
  const key = parseInt(size) > 0 ? JSON.stringify([photo.src, filter, focus, inked, lowPower, size, devicePixelRatio]) : undefined
  const { failed, draws, drawn } = usePicture(photoStills, key)
  const [shown, setShown] = useState<Photo>()
  const picture = key === undefined ? undefined : photoStills.picture(key)
  const next = picture !== undefined ? { src: picture, quick: photo.quick } : failed && drawn.key === key ? photo : undefined
  if (next && next.src !== shown?.src) setShown(next)
  return <div ref={box} data-image-filter={!next ? 'drawing' : picture !== undefined ? 'drawn' : 'failed'} style={fill}>
    {draws && <DrawOnce key={drawn.key} take={pictureOf} onDrawn={drawn.done}>
      <Loaded src={photo.src} onError={() => drawn.done(undefined)}>{image =>
        <Filter {...{ src: photo.src, filter, fit: 'fill', focus, keyColor, appearance, lowPower }} image={image} box={boxOf(size)} />}</Loaded>
    </DrawOnce>}
    {children(shown)}
  </div>
}

/** Loads the image first, so one that can't load is known to have failed. */
function Loaded({ src, onError, children }: { src: string; onError: () => void; children: (image: HTMLImageElement) => ReactNode }) {
  const [image, setImage] = useState<HTMLImageElement>()
  const failed = useRef(onError)
  failed.current = onError
  useEffect(() => {
    let live = true
    const next = new Image()
    next.crossOrigin = 'anonymous'
    next.src = src
    next.decode().then(() => { if (live) setImage(next) }, () => { if (live) failed.current() })
    return () => { live = false }
  }, [src])
  return image ? children(image) : null
}

/** A box from its size as `useBoxSize` gives it, such as `800x480`. */
function boxOf(size: string): ImageSize {
  const [width = 0, height = 0] = size.split('x').map(Number)
  return { width, height }
}

/** Where an image lies when all of it is shown in a box of `size`. The filter covers only that, so the bars beside it stay clear. */
function fitted({ width, height }: ImageSize, image: HTMLImageElement, focus: { x: number; y: number }) {
  const drawn = paintedWidth({ width, height }, { width: image.naturalWidth, height: image.naturalHeight }, 'fit')
  const tall = (drawn * image.naturalHeight) / image.naturalWidth
  return { position: 'absolute', left: (width - drawn) * focus.x, top: (height - tall) * focus.y, width: drawn, height: tall } as const
}

/** The canvas as an object URL, decoded, so it takes the canvas's place without a flash. */
async function pictureOf(canvas: HTMLCanvasElement) {
  // JPEG: every browser can write one, and a filtered image is opaque.
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.94))
  if (!blob) return undefined
  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.src = url
  await image.decode().catch(() => undefined)
  return url
}

const between = (low: number, high: number, amount: number) => low + ((high - low) * amount) / 100

/** Each filter's one slider sets the part of the shader that changes its look most; the rest is chosen to sit behind widgets. */
function Filter({ image, filter, focus, keyColor, appearance, lowPower, preview, box }: FilteredImageProps & { image: HTMLImageElement; box: ImageSize }) {
  const { amount } = filter
  const own = filter.colors === 'image'
  const light = appearance === 'light'
  const { ink, back } = filterInk(keyColor, appearance)
  // A preview is drawn larger and scaled down, or its dots turn into moiré.
  const sharpness = preview ? 4 : 1
  const drawnRatio = Math.max(sharpness, devicePixelRatio)
  const dot = Math.max(1, Math.round(between(1, 6, amount))) * (preview ? box.width / previewScreen : 1)
  // Four grids of fine dots need twice a standard screen's pixels, or they turn into a plaid. Large screens have fewer to give.
  const printSharpness = Math.max(2, sharpness), maxPixelCount = lowPower ? 1280 * 800 : 2560 * 1600
  const printRatio = Math.min(Math.max(printSharpness, devicePixelRatio), Math.sqrt(maxPixelCount / (box.width * box.height)))
  const common = {
    image: image as unknown as string, speed: 0, frame: 0,
    // A hair larger, so the image's own edge is never a line around the screen.
    scale: 1.01, fit: 'cover' as const, originX: focus.x, originY: focus.y,
    minPixelRatio: sharpness,
    maxPixelCount,
    // Keeps what it drew readable, to take a picture of it.
    webGlContextAttributes: { preserveDrawingBuffer: true }, style: fill,
  }
  switch (filter.preset) {
    case 'paper': return <PaperTexture {...common} colorBack="#ffffff" colorPaper="#ffffff" colorShadow="#9a958c" blending={between(0.35, 0.9, amount)}
      distortion={0} angle={300} roughness={between(0.08, 0.45, amount)} roughnessSize={0.12} roughnessRows={0} fiber={between(0.15, 0.7, amount)}
      fiberSize={0.22} folds={0} wrinkles={0} crumples={0} drops={between(0, 0.12, amount)} seed={49} />
    // Enlarged, more for larger glass: it bends in what is past the image's edges, which is clear. Much larger glass
    // than this leaves dark lines there at any scale.
    case 'glass': return <FlutedGlass {...common} scale={between(1.18, 1.25, amount)} colorBack="#00000000" shape="lines" distortionShape="prism"
      size={between(0.35, 0.85, amount)} distortion={0.55} shadows={0.18} highlights={0.06} blur={0.15} edges={0} angle={0} />
    case 'halftone': return <HalftoneDots {...common} colorBack={own ? halftoneGround : back} colorFront={ink} originalColors={own} type="classic" grid="hex"
      size={between(0.25, 0.8, amount)} radius={own ? 1.45 : 1.15} contrast={own ? 0.1 : 0.55} inverted={!own && !light}
      grainMixer={0} grainOverlay={0} />
    // Whole pixels, so the pattern is even. The bright parts take the lighter of the two colours.
    case 'dither': return <ImageDithering {...common} colorFront={light ? back : ink} colorHighlight={light ? back : ink} colorBack={light ? ink : back} originalColors={own} type="8x8"
      size={preview ? Math.max(1, Math.round(dot * drawnRatio)) / drawnRatio : dot} colorSteps={own ? 4 : 3} />
    // Cyan, magenta, yellow and black dots on off-white paper, always in those inks.
    case 'cmyk': return <HalftoneCmyk {...common} minPixelRatio={printSharpness} colorBack="#fbfaf5" colorC="#00b4ff" colorM="#fc519f" colorY="#ffd800" colorK="#231f20" type="ink"
      size={printSize(preview ? Math.max(2, between(3, 10, amount) * box.width / previewScreen) : between(3, 10, amount), box, { width: image.naturalWidth, height: image.naturalHeight }, printRatio)} contrast={1} softness={1} gridNoise={0.2} floodC={0.15} floodM={0} floodY={0} floodK={0}
      gainC={0.3} gainM={0} gainY={0.2} gainK={0} grainSize={0.5} grainMixer={0} grainOverlay={0} />
  }
}

/** What shows between the dots of a halftone in the image's colours. */
const halftoneGround = '#0b0c0e'

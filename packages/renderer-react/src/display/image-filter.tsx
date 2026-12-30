// SPIKE: image filters for backgrounds, drawn with Paper Shaders. Throwaway.
import { hexToOklch } from './style.ts'
import { keyRamp, oklchToHex } from './background.ts'
import { FlutedGlass, HalftoneCmyk, HalftoneDots, ImageDithering, LensDistortion, PaperTexture, Water } from '@paper-design/shaders-react'

export type ImageFilter = { preset: 'paper' | 'glass' | 'print' | 'halftone' | 'dither' | 'water' | 'prism'; amount: number; colors: 'image' | 'key' }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

export default function ImageFilterCanvas({ src, filter, fit, focus, ink, back, dark = true, lowPower, previewScale = 1, minPixelRatio = 1 }: {
  src: string; filter: ImageFilter; fit: 'fill' | 'fit'; focus: { x: number; y: number }; ink: string; back: string; dark?: boolean; lowPower: boolean; previewScale?: number; minPixelRatio?: number
}) {
  const t = filter.amount / 100
  const common = {
    image: src, speed: 0, frame: 0, fit: fit === 'fill' ? 'cover' as const : 'contain' as const, scale: 1, originX: focus.x, originY: focus.y,
    minPixelRatio, maxPixelCount: lowPower ? 1280 * 800 : 2560 * 1600, style: { position: 'absolute' as const, inset: 0 },
    webGlContextAttributes: { preserveDrawingBuffer: true }, 'data-filter': filter.preset,
  }
  const own = filter.colors === 'image'
  switch (filter.preset) {
    case 'paper': return <PaperTexture {...common} colorBack="#ffffff" colorPaper="#ffffff" colorShadow="#9a958c" blending={mix(0.35, 0.9, t)} distortion={0} angle={300}
      roughness={mix(0.08, 0.45, t)} roughnessSize={0.12} roughnessRows={0} fiber={mix(0.15, 0.7, t)} fiberSize={0.22}
      folds={0} wrinkles={0} crumples={0} drops={mix(0, 0.12, t)} seed={49} />
    case 'glass': return <FlutedGlass {...common} scale={1.18} colorBack="#00000000" shape="lines" distortionShape="prism" size={mix(0.35, 0.95, t)} distortion={0.55}
      shadows={0.18} highlights={0.06} blur={0.15} edges={0} angle={0} />
    case 'print': return <HalftoneCmyk {...common} colorBack="#fbfaf5" size={mix(0.02, 0.35, t)} type="dots" contrast={0.75} softness={1} gridNoise={0} floodC={0} gainC={0} gainY={0} />
    case 'halftone': return <HalftoneDots {...common} colorBack={own ? '#0b0c0e' : back} colorFront={ink} originalColors={own} type={own ? 'classic' : 'classic'} grid="hex"
      size={mix(0.25, 0.8, t)} radius={own ? 1.45 : 1.15} contrast={own ? 0.1 : 0.55} inverted={!own && dark} grainMixer={0} grainOverlay={0} />
    case 'dither': return <ImageDithering {...common} colorFront={ink} colorHighlight={ink} colorBack={back} originalColors={own} type="8x8"
      size={Math.max(1, Math.round(mix(1, 6, t)) * previewScale)} colorSteps={own ? 4 : 3} />
    case 'water': return <Water {...common} colorBack="#909090" colorHighlight="#ffffff" highlights={0.12} layering={0.4} edges={0} waves={mix(0, 0.5, t)} caustic={mix(0.05, 0.4, t)} size={0.8} frame={8000} />
    case 'prism': return <LensDistortion {...common} spread={mix(0.05, 0.5, t)} bias={0} perspective={1} count={24} dispersion={1} dispersionShift={0.6} focusCenter={0.5} focusEdges={0} swirl={0} lensBulge={0} grainOverlay={0.05} />
  }
}

/** The two colours a key-coloured filter prints with: calm enough to sit behind widgets. */
export function filterInk(keyHex: string, appearance: 'light' | 'dark') {
  const key = hexToOklch(keyHex)
  return appearance === 'dark'
    ? { ink: oklchToHex({ l: 0.56, c: Math.min(key.c, 0.1), h: key.h }), back: keyRamp(keyHex, 'dark')[0]! }
    : { ink: oklchToHex({ l: 0.72, c: Math.min(key.c, 0.09), h: key.h }), back: oklchToHex({ l: 0.95, c: 0.02, h: key.h }) }
}

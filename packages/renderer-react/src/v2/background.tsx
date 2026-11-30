import { Component, useEffect, useState, type ReactNode } from 'react'
import { DotOrbit, GrainGradient, MeshGradient, Waves } from '@paper-design/shaders-react'
import type { V1Background } from '@haku/contracts'
import {
  renditionWidth, shaderAnimates, shaderColors, shaderFallback, shaderFps, shaderFrame, type ShaderBackground,
} from './background.ts'
import { useDisplayStyle } from './surface.tsx'

/** Where the host loads an image rendition from: the runtime route on a display, the Studio route in Studio. */
export type BackgroundImageUrl = (imageId: string, width: number) => string

/**
 * A page background behind the widgets (ADR-005, HAK-127): a colour, an uploaded image or a Paper shader. Without a
 * way to load images, or without WebGL 2, it falls back to the canvas colour or a gradient of the shader's colours.
 */
export function DisplayBackground({ background, sizeCssPx, imageUrl }: {
  background: V1Background | null | undefined
  /** The longer side of the screen, to choose an image rendition. */
  sizeCssPx: number
  imageUrl?: BackgroundImageUrl
}) {
  if (!background) return null
  if (background.type === 'solid') return <div className="hd-background" style={{ backgroundColor: background.color }} />
  if (background.type === 'image') return <ImageBackground background={background} sizeCssPx={sizeCssPx} imageUrl={imageUrl} />
  return <ShaderLayer background={background} />
}

function ImageBackground({ background, sizeCssPx, imageUrl }: {
  background: Extract<V1Background, { type: 'image' }>; sizeCssPx: number; imageUrl?: BackgroundImageUrl
}) {
  const { lowPower } = useDisplayStyle()
  const width = renditionWidth(sizeCssPx, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, lowPower)
  const src = imageUrl?.(background.imageId, width)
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

/** Drives the shader's frame at 30 fps at most, paused while the page is hidden. */
function useShaderFrame(background: ShaderBackground, animates: boolean) {
  const [frame, setFrame] = useState(() => shaderFrame(background, 0, false))
  useEffect(() => {
    if (!animates) {
      setFrame(shaderFrame(background, 0, false))
      return
    }
    let raf = 0
    let elapsed = 0
    let last: number | null = null
    let drawn = -Infinity
    const tick = (now: number) => {
      if (last !== null && !document.hidden) elapsed += Math.min(now - last, 250)
      last = now
      if (elapsed - drawn >= 1000 / shaderFps) {
        drawn = elapsed
        setFrame(shaderFrame(background, elapsed, true))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [animates, background.speed, background.preset])
  return frame
}

function ShaderLayer({ background }: { background: ShaderBackground }) {
  const style = useDisplayStyle()
  const reducedMotion = useReducedMotion()
  const colors = shaderColors(background, style.keyColor, style.appearance)
  const fallback = <div className="hd-background" data-background="shader-fallback" style={{ backgroundImage: shaderFallback(colors) }} />
  if (!supportsWebGl2()) return fallback
  return <ShaderBoundary fallback={fallback}>
    <ShaderCanvas background={background} colors={colors} animates={shaderAnimates(background, style.lowPower, reducedMotion)}
      back={style.appearance === 'dark' ? '#050506' : '#f4f4f2'} lowPower={style.lowPower} />
  </ShaderBoundary>
}

function ShaderCanvas({ background, colors, animates, back, lowPower }: {
  background: ShaderBackground; colors: string[]; animates: boolean; back: string; lowPower: boolean
}) {
  const frame = useShaderFrame(background, animates)
  // Speed stays 0: the frame above is the only clock, so the shader never draws faster than 30 fps.
  const common = {
    className: 'hd-background', 'data-background': 'shader', speed: 0, frame, minPixelRatio: 1,
    maxPixelCount: lowPower ? 640 * 400 : 1920 * 1080, style: { position: 'absolute' as const, inset: 0 },
  }
  switch (background.preset) {
    case 'meshGradient': return <MeshGradient {...common} colors={colors} distortion={0.8} swirl={0.1} />
    case 'grainGradient': return <GrainGradient {...common} colorBack={back} colors={colors} softness={0.5} intensity={0.5} noise={0.2} shape="corners" />
    case 'waves': return <Waves {...common} colorBack={colors[0]} colorFront={colors[colors.length > 2 ? 2 : 1]} />
    case 'dotOrbit': return <DotOrbit {...common} colorBack={back} colors={colors} size={1} />
  }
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

import { DotOrbit, GrainGradient, MeshGradient, Warp } from '@paper-design/shaders-react'
import type { ShaderBackground } from './background.ts'
import { useShaderFrame } from './shader-frame.ts'

export default function ShaderCanvas({ background, colors, animates, paused, back, lowPower, capture }: {
  background: ShaderBackground; colors: string[]; animates: boolean; paused?: boolean; back: string; lowPower: boolean
  /** Keeps what it drew readable, to take a picture of it. */
  capture?: boolean
}) {
  const frame = useShaderFrame(background, animates, paused)
  // Speed stays 0: the frame above is the only clock, so the shader never draws faster than 30 fps.
  const common = {
    className: 'hd-background', 'data-background': 'shader', speed: 0, frame, minPixelRatio: 1,
    ...(capture ? { webGlContextAttributes: { preserveDrawingBuffer: true } } : {}),
    maxPixelCount: lowPower ? 640 * 400 : 1920 * 1080, style: { position: 'absolute' as const, inset: 0 },
  }
  switch (background.preset) {
    case 'meshGradient': return <MeshGradient {...common} colors={colors} distortion={0.8} swirl={0.1} />
    case 'grainGradient': return <GrainGradient {...common} colorBack={back} colors={colors} softness={0.5} intensity={0.5} noise={0.2} shape="corners" />
    case 'warp': return <Warp {...common} colors={colors} proportion={0.45} softness={1} distortion={0.25} swirl={0.8} swirlIterations={10} shapeScale={0.1} shape="checks" />
    case 'dotOrbit': return <DotOrbit {...common} colorBack={back} colors={colors} size={1} />
  }
}


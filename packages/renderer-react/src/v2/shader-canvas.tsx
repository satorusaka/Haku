import { useEffect, useState } from 'react'
import { DotOrbit, GrainGradient, MeshGradient, Waves } from '@paper-design/shaders-react'
import { shaderFps, shaderFrame, type ShaderBackground } from './background.ts'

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

export default function ShaderCanvas({ background, colors, animates, back, lowPower }: {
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
    case 'waves': return <Waves {...common} colorBack={colors[0]} colorFront={colors[colors.length > 2 ? 2 : 1]} shape={1} frequency={0.4} amplitude={0.35} spacing={1.6} proportion={0.2} softness={0.8} scale={1.2} />
    case 'dotOrbit': return <DotOrbit {...common} colorBack={back} colors={colors} size={1} />
  }
}


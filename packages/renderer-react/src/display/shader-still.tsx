import { useEffect, useRef, useState, type ComponentProps } from 'react'
import ShaderCanvas from './shader-canvas.tsx'
import { DrawOnce, fill, useBoxSize, usePicture } from './still-picture.tsx'
import { createStills } from './stills.ts'

type Shader = Omit<ComponentProps<typeof ShaderCanvas>, 'paused' | 'capture'>

const stills = createStills()
/** How long a shader takes to give way to its picture. */
const fadeMs = 400
// JPEG: every browser can write one, and a shader is opaque.
const jpeg = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/jpeg', 0.92)

/**
 * A shader as a still page shows it (HAK-700): a picture of its first frame, which is also where the shader starts, so a
 * page that starts moving carries on from its picture. While `moving` it is the shader itself.
 */
export default function ShaderStill({ moving, ...shader }: Shader & { moving: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const size = useBoxSize(box)
  const { background, colors, back, lowPower } = shader
  const { picture, draws, drawn } = usePicture(stills, size && !moving ? JSON.stringify([background.preset, colors, back, lowPower, size]) : undefined)
  // The shader stays over its picture until that is there, then fades into it.
  const [live, setLive] = useState(moving)
  if (moving && !live) setLive(true)
  const leaving = live && !moving && picture !== undefined
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLive(false), fadeMs)
    return () => clearTimeout(timer)
  }, [leaving])
  return <div ref={box} data-shader={live ? 'moving' : 'still'} style={fill}>
    {picture !== undefined && <div style={{ ...fill, backgroundImage: `url(${picture})`, backgroundSize: '100% 100%' }} />}
    {draws && <DrawOnce key={drawn.key} take={jpeg} onDrawn={drawn.done}><ShaderCanvas {...shader} animates={false} capture /></DrawOnce>}
    {live && <div style={{ ...fill, ...(leaving ? { opacity: 0, transition: `opacity ${fadeMs}ms linear` } : {}) }}>
      <ShaderCanvas {...shader} paused={!moving} />
    </div>}
  </div>
}

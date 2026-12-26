import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'
import ShaderCanvas from './shader-canvas.tsx'
import { createStills } from './shader-stills.ts'

type Shader = Omit<ComponentProps<typeof ShaderCanvas>, 'paused' | 'capture'>

const stills = createStills()
/** How long colours must hold before they are drawn: a song's colours blend into the next one's over many frames. */
const settleMs = 200
/** How long a shader takes to give way to its picture. */
const fadeMs = 400
/** Frames to wait for a shader to draw before its page goes without a picture. */
const drawFrames = 300
const fill = { position: 'absolute', inset: 0 } as const

/**
 * A shader as a still page shows it (HAK-700): a picture of its first frame, which is also where the shader starts, so a
 * page that starts moving carries on from its picture. While `moving` it is the shader itself.
 */
export default function ShaderStill({ moving, ...shader }: Shader & { moving: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState('')
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => setSize(element.offsetWidth + 'x' + element.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const { background, colors, back, lowPower } = shader
  const { picture, draws, drawn } = usePicture(size && !moving ? JSON.stringify([background.preset, colors, back, lowPower, size]) : undefined)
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
    {draws && <Drawing key={drawn.key} {...shader} onDrawn={drawn.done} />}
    {live && <div style={{ ...fill, ...(leaving ? { opacity: 0, transition: `opacity ${fadeMs}ms linear` } : {}) }}>
      <ShaderCanvas {...shader} paused={!moving} />
    </div>}
  </div>
}

/** The picture for `key`, the last one while the next is drawn, and whether this page is the one to draw it. */
function usePicture(key: string | undefined) {
  const [asked, setAsked] = useState(key)
  const [shown, setShown] = useState(() => key === undefined ? undefined : stills.picture(key))
  const [draws, setDraws] = useState(false)
  useEffect(() => {
    if (key === asked) return
    // The first one is asked for at once.
    const timer = setTimeout(() => setAsked(key), asked === undefined || key === undefined ? 0 : settleMs)
    return () => clearTimeout(timer)
  }, [key, asked])
  useEffect(() => {
    if (asked === undefined) { setShown(undefined); return }
    const hear = () => {
      const picture = stills.picture(asked)
      if (picture !== undefined) setShown(picture)
      setDraws(turn.draws())
    }
    const turn = stills.ask(asked, () => hear())
    hear()
    return () => { turn.release(); setDraws(false) }
  }, [asked])
  return { picture: shown, draws, drawn: { key: asked, done: (picture: string | undefined) => stills.drawn(asked!, picture) } }
}

/** Draws the shader once and hands over its picture. */
function Drawing({ onDrawn, ...shader }: Shader & { onDrawn: (picture: string | undefined) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const done = useRef(onDrawn)
  done.current = onDrawn
  useEffect(() => {
    let left = drawFrames
    let frame = requestAnimationFrame(function look() {
      const canvas = box.current?.querySelector('canvas')
      const drawn = canvas && isDrawn(canvas)
      if (!drawn && left-- > 0) { frame = requestAnimationFrame(look); return }
      // JPEG: every browser can write one, and a shader is opaque.
      done.current(drawn ? canvas.toDataURL('image/jpeg', 0.92) : undefined)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div ref={box} style={fill}><ShaderCanvas {...shader} animates={false} capture /></div>
}

/** A shader's canvas is clear until its first frame, which fills it. */
function isDrawn(canvas: HTMLCanvasElement) {
  if (!canvas.width || !canvas.height) return false
  const dot = document.createElement('canvas')
  dot.width = dot.height = 1
  const context = dot.getContext('2d')
  if (!context) return false
  context.drawImage(canvas, 0, 0, 1, 1)
  return context.getImageData(0, 0, 1, 1).data[3]! > 250
}

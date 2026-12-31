import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Stills } from './stills.ts'
// A shader drawn once and kept as a picture: for still previews of shaders (HAK-700) and filtered images (HAK-838).

/** How long a look must hold before it is drawn: a song's colours blend into the next one's over many frames. */
const settleMs = 200
/** Frames to wait for a shader to draw before its page goes without a picture. */
const drawFrames = 300
export const fill = { position: 'absolute', inset: 0 } as const

/** The box's size in CSS pixels, as `800x480`; empty until it is measured. */
export function useBoxSize(box: RefObject<HTMLElement | null>) {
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
  return size
}

/**
 * The picture for `key`, the last one while the next is drawn, and whether this page is the one to draw it. `failed`
 * once it couldn't be drawn.
 */
export function usePicture(stills: Stills, key: string | undefined) {
  const [asked, setAsked] = useState(key)
  const [shown, setShown] = useState(() => key === undefined ? undefined : stills.picture(key))
  const [draws, setDraws] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (key === asked) return
    // The first one is asked for at once.
    const timer = setTimeout(() => setAsked(key), asked === undefined || key === undefined ? 0 : settleMs)
    return () => clearTimeout(timer)
  }, [key, asked])
  useEffect(() => {
    if (asked === undefined) { setShown(undefined); setFailed(false); return }
    const hear = () => {
      const picture = stills.picture(asked)
      if (picture !== undefined) setShown(picture)
      setDraws(turn.draws())
      setFailed(picture === undefined && !turn.waits())
    }
    const turn = stills.ask(asked, () => hear())
    hear()
    return () => { turn.release(); setDraws(false) }
  }, [stills, asked])
  return { picture: shown, failed, draws, drawn: { key: asked, done: (picture: string | undefined) => stills.drawn(asked!, picture) } }
}

/** Draws the shader inside it once and hands over the picture `take` makes of its canvas, or undefined without one. */
export function DrawOnce({ take, onDrawn, children }: {
  take: (canvas: HTMLCanvasElement) => string | undefined | Promise<string | undefined>
  onDrawn: (picture: string | undefined) => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const done = useRef(onDrawn)
  done.current = onDrawn
  useEffect(() => {
    let left = drawFrames
    let frame = requestAnimationFrame(function look() {
      const canvas = box.current?.querySelector('canvas')
      const drawn = canvas && isDrawn(canvas)
      if (!drawn && left-- > 0) { frame = requestAnimationFrame(look); return }
      if (!drawn) { done.current(undefined); return }
      // Handed over even if the page has gone by then: another may want it, and nothing else would let go of it.
      void Promise.resolve(take(canvas)).then(picture => done.current(picture), () => done.current(undefined))
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div ref={box} style={fill}>{children}</div>
}

/**
 * A canvas starts at 300×150, and a shader can draw on it before it is given its real size. After that it is clear until
 * the shader's first frame, which fills it.
 */
function isDrawn(canvas: HTMLCanvasElement) {
  if (!canvas.width || !canvas.height || (canvas.width === 300 && canvas.height === 150 && !(canvas.clientWidth === 300 && canvas.clientHeight === 150))) return false
  const dot = document.createElement('canvas')
  dot.width = dot.height = 1
  const context = dot.getContext('2d')
  if (!context) return false
  context.drawImage(canvas, 0, 0, 1, 1)
  return context.getImageData(0, 0, 1, 1).data[3]! > 250
}

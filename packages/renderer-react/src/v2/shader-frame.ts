import { useEffect, useRef, useState } from 'react'
import { shaderFps, shaderFrame, type ShaderBackground } from './background.ts'

/**
 * Drives a shader's frame at 30 fps at most, paused while the page is hidden. `paused` holds the frame it shows (a page
 * moving or not on screen) and asks for no animation frames; unpausing carries on from the same moment, never from the
 * start. Only `animates: false` returns to the still frame.
 */
export function useShaderFrame(background: ShaderBackground, animates: boolean, paused = false) {
  const [frame, setFrame] = useState(() => shaderFrame(background, 0, false))
  // Shader time survives pauses: it only moves while the shader runs.
  const elapsed = useRef(0)
  useEffect(() => {
    if (!animates) {
      elapsed.current = 0
      setFrame(shaderFrame(background, 0, false))
      return
    }
    if (paused) return
    let raf = 0
    let last: number | null = null
    let drawn = -Infinity
    const tick = (now: number) => {
      if (last !== null && !document.hidden) elapsed.current += Math.min(now - last, 250)
      last = now
      if (elapsed.current - drawn >= 1000 / shaderFps) {
        drawn = elapsed.current
        setFrame(shaderFrame(background, elapsed.current, true))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [animates, paused, background.speed, background.preset])
  return frame
}

import { useEffect, useState } from 'react'

export type Bounds = { width: number; height: number }

/** The layout viewport, which iOS updates with the rotation; innerWidth and innerHeight can lag behind it. */
export function measureScreen(): Bounds {
  const root = document.documentElement
  return { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight }
}

/**
 * The screen's size in CSS px, kept current through rotation. Safari on iPad can fire `resize` while one side still
 * has its old value and then never fire again, leaving a portrait width with a landscape height (1024 × 992 on a
 * 12.9″ iPad). So every resize, orientation change or visual viewport change is measured again over the next frames
 * and once the rotation has settled.
 */
export function useScreenBounds() {
  const [bounds, setBounds] = useState<Bounds>(measureScreen)
  useEffect(() => {
    let frame = 0
    const timers: number[] = []
    const measure = () => setBounds(current => {
      const next = measureScreen()
      return next.width === current.width && next.height === current.height ? current : next
    })
    const settle = () => {
      measure()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { measure(); frame = requestAnimationFrame(measure) })
      timers.splice(0).forEach(timer => window.clearTimeout(timer))
      timers.push(window.setTimeout(measure, 250), window.setTimeout(measure, 750))
    }
    window.addEventListener('resize', settle)
    window.addEventListener('orientationchange', settle)
    window.visualViewport?.addEventListener('resize', settle)
    screen.orientation?.addEventListener?.('change', settle)
    settle()
    return () => {
      window.removeEventListener('resize', settle)
      window.removeEventListener('orientationchange', settle)
      window.visualViewport?.removeEventListener('resize', settle)
      screen.orientation?.removeEventListener?.('change', settle)
      cancelAnimationFrame(frame)
      timers.forEach(timer => window.clearTimeout(timer))
    }
  }, [])
  return bounds
}

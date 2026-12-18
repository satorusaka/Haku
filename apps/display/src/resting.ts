import { useEffect, useRef, useState } from 'react'

// A Full Page Home is the screen saver (doc 35, HAK-379). Once nobody has touched the display for the idle time and it
// shows Home, it rests: the widget draws its ambient variant, and the first touch only wakes the display. That touch
// never reaches a control on the page.

const inputs = ['pointerdown', 'keydown', 'wheel'] as const

/**
 * True while `enabled` (Home is a Full Page page and idle return is on) and nobody has touched the display for
 * `seconds`. The first touch, key or wheel while resting wakes it and is swallowed, along with the click that follows.
 * `onWake` runs on that touch. With `restAtOnce` it rests as soon as it is enabled (night dimming starting), not
 * `seconds` later.
 */
export function useResting(enabled: boolean, seconds: number, onWake?: () => void, restAtOnce = false) {
  const [resting, setResting] = useState(() => restAtOnce && enabled && seconds > 0)
  // Enabled or disabled since the last render: start over in this render, so no frame draws the old state.
  const [was, setWas] = useState(enabled)
  if (was !== enabled) {
    setWas(enabled)
    setResting(restAtOnce && enabled && seconds > 0)
  }
  const wake = useRef(onWake)
  wake.current = onWake
  const current = useRef(false)
  current.current = resting
  useEffect(() => {
    const atOnce = restAtOnce && enabled && seconds > 0
    current.current = atOnce
    setResting(atOnce)
    if (!enabled || seconds <= 0) return
    let timer = 0
    let swallowUntil = 0
    const restart = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setResting(true), seconds * 1000)
    }
    const input = (event: Event) => {
      if (current.current) {
        // The waking touch: stop it here, before the page sees it, and the pointerup and click it leads to.
        event.stopPropagation()
        if (event.cancelable) event.preventDefault()
        swallowUntil = performance.now() + 600
        current.current = false
        setResting(false)
        wake.current?.()
      }
      restart()
    }
    const after = (event: Event) => {
      if (performance.now() >= swallowUntil) return
      event.stopPropagation()
      if (event.cancelable) event.preventDefault()
    }
    inputs.forEach(name => window.addEventListener(name, input, { capture: true }))
    window.addEventListener('pointerup', after, { capture: true })
    window.addEventListener('click', after, { capture: true })
    if (!atOnce) restart()
    return () => {
      inputs.forEach(name => window.removeEventListener(name, input, { capture: true }))
      window.removeEventListener('pointerup', after, { capture: true })
      window.removeEventListener('click', after, { capture: true })
      window.clearTimeout(timer)
    }
  }, [enabled, seconds, restAtOnce])
  return resting
}

/**
 * True while someone has touched the display within `seconds` (doc 35, HAK-383): a normal event then shows as a pill
 * rather than taking over the screen. Input passes through untouched.
 */
export function useInUse(seconds: number) {
  const [inUse, setInUse] = useState(false)
  useEffect(() => {
    if (seconds <= 0) return
    let timer = 0
    const input = () => {
      setInUse(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setInUse(false), seconds * 1000)
    }
    inputs.forEach(name => window.addEventListener(name, input, { capture: true, passive: true }))
    return () => {
      inputs.forEach(name => window.removeEventListener(name, input, { capture: true }))
      window.clearTimeout(timer)
    }
  }, [seconds])
  return inUse
}

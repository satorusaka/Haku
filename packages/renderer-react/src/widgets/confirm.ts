import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { WidgetNode } from '@haku/contracts/widgets'

/** Says something under an element of the tile, for a while. Returns a way to take it down early. */
export const NoticeContext = createContext<(text: string, about: HTMLElement, lasts?: number) => () => void>(() => () => {})

/** How long a button waits for its second tap. */
export const confirmFor = 4000
/** A double tap is one press: a second tap this soon after the first doesn't confirm it. */
export const confirmAfter = 350

type ButtonNode = Extract<WidgetNode, { type: 'button' }>

/** "Tap again to stop", or the widget's own words. */
export const confirmText = ({ confirm, label }: Pick<ButtonNode, 'confirm' | 'label'>): string =>
  typeof confirm === 'string' ? confirm : `Tap again to ${label.charAt(0).toLowerCase()}${label.slice(1)}`

/**
 * A button with `confirm` (HAK-602) lights on the first tap, says so under it, and acts on the second. A tap anywhere
 * else, or 4 s without one, puts it back. `confirmed` answers whether this tap acts.
 */
export function useConfirm(node: ButtonNode | undefined) {
  const ref = useRef<HTMLButtonElement>(null)
  const explain = useContext(NoticeContext)
  const [armed, setArmed] = useState(false)
  const armedAt = useRef<number | undefined>(undefined)
  const dismiss = useRef<() => void>(() => {})
  const disarm = useCallback(() => {
    armedAt.current = undefined
    dismiss.current()
    dismiss.current = () => {}
    setArmed(false)
  }, [])
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(disarm, confirmFor)
    const elsewhere = (event: Event) => { if (!ref.current?.contains(event.target as Node)) disarm() }
    document.addEventListener('pointerdown', elsewhere, true)
    return () => { clearTimeout(timer); document.removeEventListener('pointerdown', elsewhere, true) }
  }, [armed, disarm])
  // Gone from the tile (the state it was for has passed): its note goes too.
  useEffect(() => () => dismiss.current(), [])
  const confirmed = () => {
    if (!node?.confirm) return true
    const since = armedAt.current === undefined ? undefined : performance.now() - armedAt.current
    if (since === undefined) {
      armedAt.current = performance.now()
      setArmed(true)
      if (ref.current) dismiss.current = explain(confirmText(node), ref.current, confirmFor)
      return false
    }
    if (since < confirmAfter) return false
    disarm()
    return true
  }
  return { ref, armed, confirmed }
}

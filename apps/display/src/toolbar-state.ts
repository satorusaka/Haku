import { useEffect, useRef, useState } from 'react'
import { useEdgeSwipe } from './edge-swipe.ts'

// What the display toolbar shows (ADR-029, HAK-414); toolbar.tsx draws it.

export type ToolbarMode = 'hidden' | 'dots' | 'open'

/** How long the dots show after a page change, and the open toolbar after its last use. */
export const dotsMs = 1500
export const openMs = 4000

export function useToolbar({ pinned, swipeEnabled }: { pinned: boolean; swipeEnabled: boolean }) {
  const [mode, setMode] = useState<ToolbarMode>('hidden')
  const current = useRef(mode)
  current.current = mode
  const timer = useRef<number | undefined>(undefined)
  const nav = useRef<HTMLElement>(null)
  function show(next: 'dots' | 'open', ms: number) {
    setMode(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMode('hidden'), ms)
  }
  const toolbar = {
    /** Opens the whole toolbar, or keeps it open a while longer. */
    open() { show('open', openMs) },
    /** Shows the page dots after a page change; an open toolbar stays open. */
    dots() { if (current.current !== 'open') show('dots', dotsMs) },
    close() { window.clearTimeout(timer.current); setMode('hidden') },
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEdgeSwipe(swipeEnabled && !pinned, toolbar.open)
  // The next press anywhere but the toolbar closes it, and carries on to what it pressed.
  useEffect(() => {
    if (mode !== 'open' || pinned) return
    const press = (event: PointerEvent) => {
      if (nav.current?.contains(event.target as Node)) return
      toolbar.close()
    }
    window.addEventListener('pointerdown', press, { capture: true, passive: true })
    return () => window.removeEventListener('pointerdown', press, { capture: true })
  }, [mode, pinned])
  return { mode: pinned ? 'open' as const : mode, nav, ...toolbar }
}

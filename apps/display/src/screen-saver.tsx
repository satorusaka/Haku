import { useEffect, useState } from 'react'
import { WidgetV2, type DisplayFormats } from '@haku/renderer-react'
import type { V1RuntimeSettings, V2SettingValue } from '@haku/contracts'

// The screen saver (ADR-030) shows a Full Page widget with no resource inputs after the idle time. The first touch
// only wakes the display; it never reaches the page underneath.

/** True after `minutes` without a touch, key or wheel, while `enabled`. */
export function useScreenSaver(enabled: boolean, minutes: number) {
  const [active, setActive] = useState(false)
  useEffect(() => {
    setActive(false)
    if (!enabled) return
    let timer = 0
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setActive(true), minutes * 60_000)
    }
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    events.forEach(name => window.addEventListener(name, reset, { passive: true }))
    reset()
    return () => {
      events.forEach(name => window.removeEventListener(name, reset))
      window.clearTimeout(timer)
    }
  }, [enabled, minutes])
  return [active, () => setActive(false)] as const
}

export function ScreenSaver({ saver, settings, formats, onWake }: {
  saver: NonNullable<V1RuntimeSettings['screenSaver']>
  settings: Record<string, V2SettingValue>
  formats?: DisplayFormats
  onWake: () => void
}) {
  const widget = { id: '00000000-0000-4000-8000-00000000ffff', definitionId: saver.definitionId, bindings: {}, settings }
  const wake = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault()
    event.stopPropagation()
    onWake()
  }
  return <div className="react-display-saver" role="presentation" onPointerDown={wake} onPointerUp={event => event.stopPropagation()}
    onKeyDown={wake} tabIndex={-1} ref={element => element?.focus()}>
    <WidgetV2 widget={widget} manifest={saver.package} cols={0} rows={0} formats={formats} variant="ambient" />
  </div>
}

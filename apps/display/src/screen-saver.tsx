import { useEffect, useState } from 'react'
import type { GridProfile, V1RuntimeSettings, V2SettingValue } from '@haku/contracts'
import { isWidget, standardRegistry } from '@haku/contracts/v3'
import { V3Tile, type TileHost } from './v3-tile.tsx'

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

/** The screen saver: a v3 Full Page widget with no inputs, drawn as a page of the screen (doc 29). */
export function ScreenSaver({ saver, settings, profile, host, onWake }: {
  saver: NonNullable<V1RuntimeSettings['screenSaver']>
  settings: Record<string, V2SettingValue>
  profile: GridProfile
  host: TileHost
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
    {saver.package.formatVersion === 3 && isWidget(saver.package) && <V3Tile widget={widget} manifest={saver.package} registry={standardRegistry}
      profile={profile} cols={0} rows={0} state={undefined} host={host} ambient live={false} />}
  </div>
}

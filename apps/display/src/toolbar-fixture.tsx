import { useEffect, useState } from 'react'
import { DisplayBackground, DisplaySurface, defaultDisplayStyle } from '@haku/renderer-react'
import { createStore, useHeading } from './pager.tsx'
import { DisplayToolbar } from './toolbar.tsx'

// /display/fixture?toolbar draws the display toolbar (HAK-414) over a page whose bottom row of tiles sits under it.
// Tap a tile to count a press; swipe up from the bottom edge to open the toolbar; the arrow keys or its buttons change
// page, which shows the dots. &light uses the light theme.

const pages = ['home', 'kitchen', 'media']

export function ToolbarFixture({ light }: { light: boolean }) {
  const appearance = light ? 'light' : 'dark'
  const [heading] = useState(() => createStore(0))
  const position = useHeading(heading)
  const setPosition = (change: (at: number) => number) => heading.set(change(heading.get()))
  const [presses, setPresses] = useState<Record<string, number>>({})
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setPosition(at => Math.min(pages.length - 1, at + 1))
      else if (event.key === 'ArrowLeft') setPosition(at => Math.max(0, at - 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const tiles = ['Lamp', 'Fan', 'Blinds', 'Kettle', 'Porch', 'Heater', 'Hall', 'Desk']
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance, keyColor: '#54d8f4' }}>
    <main className="react-display" data-hd-ui={appearance} style={{ position: 'fixed', inset: 0 }}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <DisplayBackground background={{ type: 'shader', preset: 'meshGradient', colors: null, speed: 0 }} screenCssPx={{ width: innerWidth, height: innerHeight }} imageUrl={() => ''} />
      </div>
      <div style={{ position: 'absolute', inset: 8, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 8 }}>
        {tiles.map(name => <button key={name} type="button" data-tile={name} onClick={() => setPresses(all => ({ ...all, [name]: (all[name] ?? 0) + 1 }))}
          style={{ border: 0, borderRadius: 24, background: '#ffffff26', color: '#fff', font: '500 20px system-ui', display: 'grid', placeItems: 'end start', padding: 16 }}>
          {name} · {pages[position]} · {presses[name] ?? 0}</button>)}
      </div>
      <DisplayToolbar swipeEnabled live heading={heading} pages={pages} onSettings={false}
        onMove={step => setPosition(at => Math.max(0, Math.min(pages.length - 1, at + step)))} onHome={() => setPosition(() => 0)} onOpenSettings={() => undefined} />
    </main>
  </DisplaySurface>
}

// /display/fixture?paging: the real pager and gestures over three pages, for the paging regression
// (apps/studio-web/visual/display-paging.visual.ts). Home has a playing Media 4×4 whose cover the test serves and counts;
// Photo has its own image background and a light switch; Glow a shader background and a slider. &lowPower turns Low
// power on, &withSettings adds a Settings page on its see-through scrim after Glow. window.__rotate(index) changes page from outside the pager, as Smart rotate does.
import { useEffect, useState } from 'react'
import { defaultDisplayStyle, DisplayBackground, StyledSurface, type DisplayStyle } from '@haku/renderer-react'
import builtins from '@haku/sdk/builtins'
import { bind, setting, templates } from '@haku/sdk'
import { HomeTile, type Tile } from './home-fixture.tsx'
import { Pager, usePaging } from './pager.tsx'
import type { V1Background } from '@haku/contracts'

const media = (artwork: string) => ({
  state: 'playing', title: 'Night Drive', artist: 'Analog Coast', artwork, duration: 248, position: 70, positionAt: '2026-11-21T09:41:00', volume: 40, isOn: true,
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true },
})
const blinds = {
  formatVersion: 2 as const, key: 'fixture.blinds', release: '1.0.0', title: 'Blinds', inputs: { x: { capability: 'fixture.level.v1' } },
  settings: { label: { kind: 'text' as const, label: 'Name', default: 'Blinds' } },
  layouts: Object.entries(templates.only(templates.Slider({ input: 'x', action: 'setLevel', value: bind('x.level'), range: { min: 0, max: 100 }, name: setting('label'), icon: 'blinds' }), '4x1'))
    .map(([footprint, root]) => ({ footprint, root })),
}

const lamp = {
  formatVersion: 2 as const, key: 'fixture.lamp', release: '1.0.0', title: 'Lamp', inputs: { x: { capability: 'control.power.v1' } },
  settings: { label: { kind: 'text' as const, label: 'Name', default: 'Lamp' } },
  layouts: Object.entries(templates.only(templates.IconSwitch({ input: 'x', action: 'setPower', value: bind('x.isOn'), name: setting('label'), icon: 'lightbulb', state: { on: 'On', off: 'Off' } }), '2x2'))
    .map(([footprint, root]) => ({ footprint, root })),
}
const pages: { id: string; name: string; background?: V1Background; tiles: Tile[] }[] = [
  { id: 'home', name: 'Home', tiles: [
    { name: 'Media', col: 0, row: 0, cols: 4, rows: 4, pkg: builtins.media.package, input: 'media', value: media('/display/__paging/cover-a.png'),
      actions: ['previous', 'play', 'pause', 'next', 'setPower'], nextArtwork: '/display/__paging/cover-b.png', label: 'Living room speaker' },
    // Tinted by its cover's colour (ADR-032), which must survive a swipe too.
    { name: 'Media 4x2', col: 4, row: 0, cols: 4, rows: 2, pkg: builtins.media.package, input: 'media', value: media('/display/__paging/cover-a.png'),
      actions: ['previous', 'play', 'pause', 'next', 'setPower'], nextArtwork: '/display/__paging/cover-b.png', label: 'Kitchen speaker' },
  ] },
  { id: 'photo', name: 'Photo', background: { type: 'image', imageId: '00000000-0000-4000-8000-000000000001', fit: 'fill', focus: { x: 0.3, y: 0.4 }, dim: 30 }, tiles: [
    { name: 'Kitchen', col: 0, row: 0, cols: 2, rows: 2, pkg: lamp, value: { isOn: false }, actions: ['setPower'], label: 'Kitchen' },
  ] },
  { id: 'glow', name: 'Glow', background: { type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }, tiles: [
    { name: 'Blinds', col: 0, row: 0, cols: 4, rows: 1, pkg: blinds, value: { level: 40 }, actions: ['setLevel'], label: 'Blinds' },
  ] },
]
const pageOrder = pages.map(page => page.id)

export function PagingFixture({ lowPower, fades = true, withSettings = false }: { lowPower: boolean; fades?: boolean; withSettings?: boolean }) {
  const order = withSettings ? [...pageOrder, 'settings'] : pageOrder
  const [position, setPosition] = useState(0)
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  const style: DisplayStyle = { ...defaultDisplayStyle, lowPower: lowPower || reducedMotion }
  // As on a display: page backgrounds fade in place behind the pages (&inPane draws them in their panes, for comparison).
  const fadesOn = fades
  const paging = usePaging({ order, position, home: 'home', live: true, reducedMotion, navigate: setPosition })
  useEffect(() => {
    const globals = window as unknown as { __rotate?: (index: number) => void; __position?: () => number }
    globals.__rotate = setPosition
    globals.__position = () => position
  })
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') paging.goTo(position + 1)
      else if (event.key === 'ArrowLeft') paging.goTo(position - 1)
      else if (event.key === 'Home') setPosition(0)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  return <StyledSurface style={style}>
    <main className="react-display" {...paging.handlers} style={{ width: '100vw', height: '100vh', background: '#0b0c0e' }}>
      <Pager ref={paging.pager} panes={paging.panes} order={order} onSettled={paging.settled} seeThrough={['settings']} background={fadesOn ? (view, current) => {
        if (view === 'settings') return <div className="react-display-settings-scrim" data-page-background="settings" />
        const page = pages.find(item => item.id === view)!
        return page.background ? <section data-page-background={page.id} style={{ position: 'relative', width: 800, height: 480, overflow: 'hidden' }}>
          <DisplayBackground background={page.background} sizeCssPx={800} imageUrl={() => '/display/__paging/photo.png'} paused={!current || paging.moving} />
        </section> : null
      } : undefined} render={(view, current) => {
        if (view === 'settings') return <section aria-label="Settings" data-page="settings" style={{ width: 800, height: 480, padding: 32, color: 'var(--hd-text)', font: '500 28px system-ui' }}>Settings</section>
        const page = pages.find(item => item.id === view)!
        return <section aria-label={page.name} data-page={page.id} style={{ position: 'relative', width: 800, height: 480, overflow: 'hidden' }}>
          {!fadesOn && <DisplayBackground background={page.background} sizeCssPx={800} imageUrl={() => '/display/__paging/photo.png'} paused={!current || paging.moving} />}
          {page.tiles.map((tile, index) => <HomeTile key={tile.name} tile={tile} index={index + pages.indexOf(page) * 10} style={style} />)}
        </section>
      }} />
    </main>
  </StyledSurface>
}

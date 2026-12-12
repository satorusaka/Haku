// /display/fixture?bare&theme=solid-dark draws Clock and Date with their background off (ADR-032 amendment, bare tiles) on five page
// backgrounds: a light colour, a dark colour, a bright photo, the same photo under a 50% dim, and the key-colour shader.
// Each page also has a clock and a date with their background on, for comparison. &lowPower turns Low power on.
import { useEffect, useState } from 'react'
import type { V1Background } from '@haku/contracts'
import { defaultDisplayStyle, DisplayGrid, StyledSurface, WidgetV2, type DisplayStyle } from '@haku/renderer-react'
import { referenceProfile } from '@haku/contracts'
import builtins from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date(2026, 11, 12, 9, 41)
const photo = (dim: number): V1Background => ({ type: 'image', imageId: ids(1), fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim })
const backgrounds: [string, V1Background][] = [
  ['Light colour', { type: 'solid', color: '#ece6da' }],
  ['Dark colour', { type: 'solid', color: '#1c2430' }],
  ['Bright photo', photo(0)],
  ['Photo, 50% dim', photo(50)],
  ['Shader', { type: 'shader', preset: 'meshGradient', colors: null, speed: 0 }],
]
const clock = builtins.clock.package, date = builtins.date.package
const tiles = [
  { pkg: clock, col: 0, row: 0, cols: 4, rows: 2, caption: 'Singapore', bare: true },
  { pkg: clock, col: 4, row: 0, cols: 2, rows: 2, caption: '', bare: true },
  { pkg: clock, col: 6, row: 0, cols: 2, rows: 1, caption: '', bare: true },
  { pkg: clock, col: 6, row: 1, cols: 2, rows: 1, caption: '', bare: false },
  { pkg: clock, col: 0, row: 2, cols: 2, rows: 2, caption: 'London', bare: false },
  { pkg: date, col: 2, row: 2, cols: 2, rows: 2, caption: '', bare: true },
  { pkg: date, col: 4, row: 2, cols: 2, rows: 1, caption: '', bare: true },
  { pkg: date, col: 4, row: 3, cols: 2, rows: 1, caption: '', bare: false },
  { pkg: date, col: 6, row: 2, cols: 2, rows: 2, caption: '', bare: false },
]

/** A bright daylight "photo": sky, sun and pale ground, drawn once to a PNG so the sampler can read it. */
function useFixturePhoto() {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640; canvas.height = 384
    const draw = canvas.getContext('2d')!
    const sky = draw.createLinearGradient(0, 0, 0, 384)
    sky.addColorStop(0, '#9cc8ee'); sky.addColorStop(0.55, '#e6f0f6'); sky.addColorStop(0.56, '#d9cfb4'); sky.addColorStop(1, '#bfae86')
    draw.fillStyle = sky; draw.fillRect(0, 0, 640, 384)
    const sun = draw.createRadialGradient(480, 90, 4, 480, 90, 120)
    sun.addColorStop(0, '#fffdf2'); sun.addColorStop(1, '#fffdf200')
    draw.fillStyle = sun; draw.fillRect(0, 0, 640, 384)
    setUrl(canvas.toDataURL('image/png'))
  }, [])
  return url
}

export function BareFixture({ theme = 'solid-dark', lowPower = false }: { theme?: Theme; lowPower?: boolean }) {
  const { style: partial, page: board } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial, lowPower }
  const src = useFixturePhoto()
  if (!src) return null
  const page = (index: number) => ({
    id: ids(100 + index), name: backgrounds[index]![0], background: backgrounds[index]![1],
    widgets: tiles.map((tile, at) => ({ id: ids(200 + index * 10 + at), definitionId: ids(tile.pkg === clock ? 300 : 301), bindings: {},
      settings: (tile.pkg === clock ? { label: 'Clock', caption: tile.caption, background: !tile.bare } : { label: 'Date', background: !tile.bare }) as Record<string, string | boolean> })),
    layouts: { landscape: { type: 'grid' as const, placements: tiles.map((tile, at) => ({ instanceId: ids(200 + index * 10 + at), col: tile.col, row: tile.row, cols: tile.cols, rows: tile.rows })) } },
  })
  return <StyledSurface style={style}>
    <div data-board={`bare-${theme}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 800px)', gap: 20, padding: 20, width: 1660, ...board }}>
      {backgrounds.map(([title], index) => {
        const shown = page(index)
        return <figure key={title} style={{ margin: 0 }}>
          <figcaption style={{ font: '12px ui-monospace, monospace', color: '#8a8f98', marginBottom: 6 }}>{title}</figcaption>
          <div data-page={title} style={{ position: 'relative', width: 800, height: 480, overflow: 'hidden', borderRadius: 12 }}>
            <DisplayGrid page={shown} layout={shown.layouts.landscape} profile={referenceProfile} imageUrl={() => src}
              renderWidget={(widget, rows, cols) => <WidgetV2 widget={widget} manifest={widget.definitionId === ids(300) ? clock : date} cols={cols} rows={rows} style={style}
                state={{ instanceId: widget.id, availableActions: [], inputs: {} }} now={now} locale="en-GB" capabilities={fixtureCapabilities} />} />
          </div>
        </figure>
      })}
    </div>
  </StyledSurface>
}

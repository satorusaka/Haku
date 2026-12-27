// Draws several widgets on a grid, the way a page of a display shows them. draw-integrations.mjs photographs it.
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import type { WidgetManifest, WidgetRegistry } from '@haku/contracts/widgets'
import { assetSource } from '@haku/browser/widget-lab'
import { registerIcons, type IconData } from '@haku/renderer-react'
import { WidgetPreview, samplePhoto } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'

type Tile = { manifest: WidgetManifest; size: string; settings?: Record<string, unknown>; col: number; row: number; cols: number; rows: number }
const pitch = 88, gap = 8, margin = 24
let root: Root | undefined

Object.assign(window, {
  registerIcons: (icons: Record<string, IconData>) => registerIcons(icons),
  drawBoard({ tiles, registry, theme, picture }: { tiles: Tile[]; registry: WidgetRegistry; theme: 'dark' | 'light'; picture: string }) {
    samplePhoto.src = picture
    root ??= createRoot(document.getElementById('app')!)
    const span = (cells: number) => cells * pitch - gap
    const draw = ({ manifest, size, settings }: Tile, width: number, height: number) => <WidgetPreview key={`${manifest.key}${theme}`} manifest={manifest} footprint={size} registry={registry}
      resolveAsset={assetSource} {...(settings ? { settings } : {})}
      env={{ width, height, zoom: 110, pitch, theme, tinted: false, keyColor: '#28C697', locale: 'en-GB', hourCycle: 'h23' }} />
    const full = tiles[0]!.size === 'page'
    const width = full ? 960 : 2 * margin + span(Math.max(...tiles.map(({ col, cols }) => col + cols)))
    const height = full ? 600 : 2 * margin + span(Math.max(...tiles.map(({ row, rows }) => row + rows)))
    flushSync(() => root!.render(<div id="board" style={{ position: 'relative', width, height, overflow: 'hidden', background: theme === 'dark' ? '#0e0f11' : '#eceef0' }}>
      {full ? draw(tiles[0]!, width, height) : tiles.map((tile, index) => <div key={index} style={{ position: 'absolute', left: margin + tile.col * pitch, top: margin + tile.row * pitch, width: span(tile.cols), height: span(tile.rows) }}>
        {draw(tile, span(tile.cols), span(tile.rows))}
      </div>)}
    </div>))
  },
})

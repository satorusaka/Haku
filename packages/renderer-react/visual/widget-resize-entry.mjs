import { createElement, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import catalog from 'virtual:haku-icon-catalog'
import { DisplaySurface, defaultDisplayStyle, registerIcons } from '@haku/renderer-react'
import { WidgetPreview, WidgetResize } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/style.css'
import '@haku/renderer-react/widgets.css'
registerIcons(catalog.icons)
const root = createRoot(document.body.appendChild(document.createElement('main'))), frames = []
const pitch = 80, side = cells => cells * pitch - 8
/** Tiles, each { manifest, size, settings, style, picture }, in slots big enough for a 4x4. Drawing again keeps them. */
window.draw = async tiles => {
  flushSync(() => root.render(tiles.map(({ manifest, size, settings, style, picture }, index) => {
    const [cols, rows] = size.split('x').map(Number), width = side(cols), height = side(rows)
    const frame = frames[index] ??= createRef(), look = { ...defaultDisplayStyle, ...style }
    return createElement('figure', { key: index }, createElement('div', { className: 'place', style: { width, height } },
      createElement(WidgetResize, { footprint: size, follow: frame }, createElement(DisplaySurface, { style: look },
        createElement(WidgetPreview, { manifest, footprint: size, settings, ...(picture ? { resolveAsset: () => picture } : {}), env: { width, height, zoom: 100, pitch, locale: 'en-GB', theme: look.appearance, surface: look.surface, keyColor: '#28c697' } }))),
      createElement('div', { ref: frame, className: 'follow' })))
  })))
  await document.fonts.ready
}

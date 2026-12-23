import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
host.style.cssText = 'display:inline-grid;gap:20px;padding:24px;align-items:start;background:linear-gradient(135deg,#2c3e57,#6b4f73 50%,#c98a5b)'
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
const radii = element => { const s = getComputedStyle(element); return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(parseFloat) }
/** Mount the board and report each tile's corner, unit and every concentric box with its resolved corners. */
window.mountBoard = async (json, squircleOff) => {
  if (squircleOff) CSS.supports = () => false
  const { rows, columns } = JSON.parse(json)
  host.replaceChildren()
  host.style.gridTemplateColumns = `repeat(${columns}, max-content)`
  for (const tile of rows.flat()) {
    const cell = host.appendChild(document.createElement('section'))
    cell.dataset.name = tile.name
    cell.style.position = 'relative'
    flushSync(() => createRoot(cell).render(createElement(Widget, tile.props)))
  }
  for (let i = 0; i < 3; i++) await frame()
  await document.fonts.ready
  await frame()
  return [...host.querySelectorAll('section')].map(cell => {
    const tile = cell.querySelector('.hw')
    if (!tile) return { name: cell.dataset.name, missing: cell.innerHTML.slice(0, 300) }
    const box = tile.getBoundingClientRect()
    const at = element => { const r = element.getBoundingClientRect(); return { left: r.left - box.left, top: r.top - box.top, width: r.width, height: r.height } }
    return {
      name: cell.dataset.name, tile: { width: box.width, height: box.height, radii: radii(tile) },
      boxes: [...tile.querySelectorAll('[data-concentric]')].map(element => ({ path: element.dataset.path, ...at(element), radii: radii(element), clip: element.style.clipPath })),
      clips: [...tile.querySelectorAll('clipPath[data-tile-clip] path')].map(path => ({ d: path.getAttribute('d'), transform: path.getAttribute('transform') })),
    }
  })
}

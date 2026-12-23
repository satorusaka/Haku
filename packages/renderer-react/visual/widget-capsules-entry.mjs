import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
// A busy page, so glass, rims and shadows read against something.
host.style.cssText = 'display:inline-grid;gap:20px;padding:24px;align-items:start;' +
  'background:linear-gradient(135deg,#2c3e57,#6b4f73 45%,#c98a5b 70%,#e8d7b0)'
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount a board of capsules, one row per look, and report each tile's outline and its shadow pill. */
window.mountBoard = async (json) => {
  const { rows, columns } = JSON.parse(json)
  host.replaceChildren()
  host.style.gridTemplateColumns = `repeat(${columns}, max-content)`
  for (const tile of rows.flat()) {
    const cell = host.appendChild(document.createElement('section'))
    cell.dataset.name = tile.name
    cell.style.position = 'relative'
    if (tile.label) cell.title = tile.label
    flushSync(() => createRoot(cell).render(createElement(Widget, tile.props)))
    // The comparison row: the same tile drawn as the old round pill.
    if (tile.pill) cell.querySelector('.hw')?.removeAttribute('data-continuous')
  }
  for (let i = 0; i < 3; i++) await frame()
  await document.fonts.ready
  return [...host.querySelectorAll('section')].map(cell => {
    const tile = cell.querySelector('.hw')
    const shadow = cell.querySelector('.hw-capsule-shadow')
    const box = tile.getBoundingClientRect()
    const pill = shadow && getComputedStyle(shadow).display !== 'none' ? shadow.getBoundingClientRect() : null
    return {
      name: cell.dataset.name, shape: tile.dataset.shape, continuous: tile.hasAttribute('data-continuous'), bare: tile.hasAttribute('data-bare'),
      clip: getComputedStyle(tile).clipPath, rim: getComputedStyle(tile, '::before').clipPath,
      highlight: getComputedStyle(tile, '::after').clipPath,
      tileShadow: getComputedStyle(tile).boxShadow,
      pill: pill && { left: pill.left - box.left, top: pill.top - box.top, width: pill.width, height: pill.height, shadow: getComputedStyle(shadow).boxShadow },
      width: box.width, height: box.height,
    }
  })
}

import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3 } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
const host = document.body.appendChild(document.createElement('main'))
host.style.cssText = 'display:inline-grid;gap:16px;padding:16px;background:#3a4250'
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount a board of tiles, one row per appearance, and report each tile's host state. */
window.mountBoard = async (json) => {
  const { rows, columns } = JSON.parse(json)
  host.replaceChildren()
  host.style.gridTemplateColumns = `repeat(${columns}, max-content)`
  for (const tile of rows.flat()) {
    const cell = host.appendChild(document.createElement('section'))
    cell.dataset.name = tile.name
    flushSync(() => createRoot(cell).render(createElement(WidgetV3, tile.props)))
  }
  for (let i = 0; i < 3; i++) await frame()
  await document.fonts.ready
  return [...host.querySelectorAll('section')].map(cell => {
    const tile = cell.querySelector('.hv3')
    const content = tile?.querySelector(':scope > :not(.hv3-tile-status)')
    return {
      name: cell.dataset.name, faded: tile?.dataset.faded === 'true', fallback: tile?.dataset.fallback === 'true',
      spoken: tile?.querySelector('.hv3-tile-status')?.textContent ?? null,
      opacity: content ? Number(getComputedStyle(content).opacity) : null,
      text: tile?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      caption: tile?.querySelector('.hv3-stale') ? 'caption' : null,
    }
  })
}

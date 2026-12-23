import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
host.style.cssText = 'display:grid;gap:20px;padding:20px;width:1400px;background:#0b0c0e'
/** One row of tiles per widget, each at the 800 × 480 reference pitch, as v2's ?builtins board. */
window.mountRows = async (json) => {
  for (const row of JSON.parse(json)) {
    const line = host.appendChild(document.createElement('div'))
    line.dataset.row = row.name
    line.style.cssText = 'display:flex;flex-wrap:wrap;align-items:flex-start;gap:12px'
    for (const tile of row.tiles) {
      const figure = line.appendChild(document.createElement('figure'))
      figure.style.margin = '0'
      figure.innerHTML = `<figcaption style="font:11px ui-monospace,monospace;color:#8a8f98;margin-bottom:4px">${tile.caption}</figcaption><section></section>`
      flushSync(() => createRoot(figure.querySelector('section')).render(createElement(Widget, { resolveAsset: source => typeof source === 'string' ? source : undefined, ...tile.props, onIntent: () => new Promise(() => {}) })))
    }
  }
  await document.fonts.ready
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
}

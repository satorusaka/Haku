import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
/** Mount one tile; the caller opens its drawer with the More button. */
window.mountTile = async (json) => {
  const props = JSON.parse(json)
  host.replaceChildren()
  const cell = host.appendChild(document.createElement('section'))
  flushSync(() => createRoot(cell).render(createElement(Widget, { ...props, onIntent: () => new Promise(() => {}) })))
  await document.fonts.ready
}

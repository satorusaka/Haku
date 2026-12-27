import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import catalog from 'virtual:haku-icon-catalog'
import { registerIcons } from '@haku/renderer-react'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
registerIcons(catalog.icons)
window.intents = []
window.ackMs = 500
const onIntent = async intent => { window.intents.push(intent.action); await new Promise(done => setTimeout(done, window.ackMs)) }
let root
// Draws, or draws again with new reports. Rows of tiles, each { caption, manifest, footprint, resources, settings, env, backdrop }.
window.mount = async (json, theme) => {
  document.documentElement.dataset.theme = theme
  const { rows } = JSON.parse(json)
  const tile = (props, index) => createElement('figure', { key: index }, createElement('div', { style: { width: props.env.width, height: props.env.height, position: 'relative', background: props.backdrop, padding: props.backdrop ? 12 : 0, borderRadius: 16 } },
    createElement(Widget, { ...props, onIntent })), createElement('figcaption', null, props.caption))
  root ??= createRoot(document.body.appendChild(document.createElement('main')))
  flushSync(() => root.render(rows.map((row, index) => createElement('section', { key: index }, row.map(tile)))))
  await document.fonts.ready
}

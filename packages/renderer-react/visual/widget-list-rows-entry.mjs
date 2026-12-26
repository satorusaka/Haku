import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import catalog from 'virtual:haku-icon-catalog'
import { registerIcons } from '@haku/renderer-react'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
registerIcons(catalog.icons)
window.intents = []
const onIntent = async ({ args, row }) => { window.intents.push([args.container ?? `${args.item}:${args.done}`, row].join('/')); await new Promise(done => setTimeout(done, 300)) }
let root
// Rows of tiles, each { caption, manifest, footprint, registry, resources, settings, env }. Drawing again keeps their state.
window.draw = async (json, theme) => {
  document.documentElement.dataset.theme = theme
  root ??= createRoot(document.body.appendChild(document.createElement('main')))
  const tile = (props, index) => createElement('figure', { key: index }, createElement('div', { style: { width: props.env.width, height: props.env.height, position: 'relative' } },
    createElement(Widget, { ...props, onIntent })), createElement('figcaption', null, props.caption))
  flushSync(() => root.render(JSON.parse(json).map((row, index) => createElement('section', { key: index }, row.map(tile)))))
  await document.fonts.ready
}

import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
const host = document.body.appendChild(document.createElement('main'))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount each widget in its own section, time the synchronous render, and report what every tile drew. */
// The list arrives as JSON text: the test bridge cannot carry very deep hostile objects.
window.mountMany = async json => {
  const list = JSON.parse(json)
  host.replaceChildren()
  const roots = list.map(() => createRoot(host.appendChild(document.createElement('section'))))
  const started = performance.now()
  flushSync(() => list.forEach((props, i) => roots[i].render(createElement(WidgetV3, props))))
  const renderMs = performance.now() - started
  await frame(); await frame()
  const tiles = [...host.querySelectorAll('section')].map(section => {
    const tile = section.querySelector('.hv3'), svg = section.querySelector('svg[data-scene=true]')
    const values = svg ? [...svg.querySelectorAll('*')].flatMap(n => [...n.attributes].map(a => a.value)).join(' ') : ''
    return { report: tile ? inspectLayout(tile) : null, elements: svg ? svg.querySelectorAll('*').length : 0,
      nonFinite: /NaN|Infinity/.test(values), text: section.innerText }
  })
  roots.forEach(root => root.unmount())
  return { renderMs, tiles }
}

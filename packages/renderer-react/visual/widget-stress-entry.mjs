import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget, inspectLayout } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount each widget in its own section, time the synchronous render, and report what every tile drew. */
// The list arrives as JSON text: the test bridge cannot carry very deep hostile objects.
window.mountMany = async json => {
  const list = JSON.parse(json)
  host.replaceChildren()
  const roots = list.map(() => createRoot(host.appendChild(document.createElement('section'))))
  const started = performance.now()
  flushSync(() => list.forEach((props, i) => roots[i].render(createElement(Widget, props))))
  const renderMs = performance.now() - started
  await frame(); await frame()
  // Charts draw after their box is measured, so the settled time covers layout, text measurement and the drawing pass.
  const settledMs = performance.now() - started
  const tiles = [...host.querySelectorAll('section')].map(section => {
    const tile = section.querySelector('.hw'), chart = section.querySelector('.hw-chart')
    const svg = section.querySelector('svg[data-scene=true]') ?? chart?.querySelector('svg')
    const values = svg ? [...svg.querySelectorAll('*')].flatMap(n => [...n.attributes].map(a => a.value)).join(' ') : ''
    return { report: tile ? inspectLayout(tile) : null, elements: svg ? svg.querySelectorAll('*').length : 0,
      nonFinite: /NaN|Infinity/.test(values), text: section.innerText,
      chart: chart ? { state: chart.dataset.state ?? null, labels: chart.querySelectorAll('text').length,
        // Every drawn mark other than a path is one mark; paths are charged by their segments.
        marks: chart.querySelectorAll('[data-mark]:not(path)').length,
        segments: [...chart.querySelectorAll('path[data-mark]')].reduce((n, p) => n + (p.getAttribute('d')?.match(/[ML]/g)?.length ?? 0), 0),
      } : null, failed: section.querySelector('[data-render-failed]')?.dataset.reason ?? null }
  })
  roots.forEach(root => root.unmount())
  return { renderMs, settledMs, tiles }
}

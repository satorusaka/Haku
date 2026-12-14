import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
const host = document.body.appendChild(document.createElement('main'))
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount one widget and report what its chart drew, after the chart has measured its box. */
window.mountChart = async json => {
  const props = JSON.parse(json)
  host.replaceChildren()
  const root = createRoot(host.appendChild(document.createElement('section')))
  flushSync(() => root.render(createElement(WidgetV3, props)))
  for (let i = 0; i < 4; i++) await frame()
  const tile = host.querySelector('.hv3')
  const svg = host.querySelector('svg[data-chart=true]')
  const box = svg?.getBoundingClientRect()
  const shapes = svg ? [...svg.querySelectorAll('[data-kind]')].map(node => ({
    kind: node.dataset.kind, mark: Number(node.dataset.mark), tag: node.tagName,
    d: node.getAttribute('d'), x: Number(node.getAttribute('x')), width: Number(node.getAttribute('width')),
    fill: node.getAttribute('fill'), stroke: node.getAttribute('stroke'), dash: node.getAttribute('stroke-dasharray'),
    current: node.dataset.current === 'true', openEnd: node.dataset.openEnd === 'true', offScale: node.dataset.offScale ?? null,
  })) : []
  const values = svg ? [...svg.querySelectorAll('*')].flatMap(n => [...n.attributes].map(a => a.value)).join(' ') : ''
  const result = {
    report: tile ? inspectLayout(tile) : null, box: box ? [Math.round(box.width), Math.round(box.height)] : null,
    domain: svg?.dataset.domain ?? null, clipped: Number(svg?.dataset.clipped ?? 0), empty: svg?.dataset.empty === 'true',
    unavailable: svg?.dataset.unavailable === 'true', failed: host.querySelector('[data-render-failed]')?.dataset.reason ?? null,
    shapes, nonFinite: /NaN|Infinity/.test(values),
  }
  root.unmount()
  return result
}

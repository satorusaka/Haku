import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
const host = document.body.appendChild(document.createElement('main'))
host.style.cssText = 'display:inline-block;padding:16px;background:#0b0b0c'
const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
/** Mount one widget and report what its chart drew, after the chart has measured its box. */
window.mountChart = async (json, keep = false) => {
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
    description: host.querySelector('.hv3-chart')?.getAttribute('aria-label') ?? null,
    state: host.querySelector('.hv3-chart')?.dataset.state ?? null,
    faded: tile?.dataset.faded === 'true', spoken: tile?.querySelector('.hv3-tile-status')?.textContent ?? null,
    status: host.querySelector('.hv3-chart-status, [data-status]')?.textContent ?? null,
    plot: svg?.dataset.plot?.split(' ').map(Number) ?? null,
    ticks: svg ? Object.fromEntries(['x', 'y'].map(axis => [axis, [...svg.querySelectorAll(`[data-axis=${axis}]`)].map(t => {
      const r = t.getBoundingClientRect(); return { text: t.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    })])) : null,
    legend: svg ? [...svg.querySelectorAll('.hv3-chart-legend text')].map(t => t.textContent) : [],
    ruleLabels: svg ? [...svg.querySelectorAll('[data-rule-label]')].map(t => t.textContent) : [],
    overflow: host.querySelector('.hv3-chart')?.dataset.overflow === 'true',
  }
  if (!keep) root.unmount()
  return result
}

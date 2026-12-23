// Bundled from trusted source into the development lab's measurement worker. No author code is evaluated.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget, inspectLayout } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))

/** Defines window.measureTargets: render one widget at each target, wait for fonts and layout, then inspect every tile. */
export function installMeasurement(resolveAsset) {
  window.measureTargets = async ({ props, targets }) => {
    const root = createRoot(document.body.appendChild(document.createElement('main')))
    const started = performance.now()
    flushSync(() => root.render(targets.map(({ variant, env }, index) =>
      <section key={index}>
        <Widget resolveAsset={resolveAsset} {...props} variant={variant} env={env} onIntent={async () => { throw Error('Measurement is read-only') }} />
      </section>)))
    const renderMs = Math.round((performance.now() - started) * 10) / 10
    await frame()
    await document.fonts.ready
    await frame()
    await frame()
    if (Array.from(document.fonts).some(font => font.status === 'error')) throw Error('Font unavailable')
    const reports = Array.from(document.querySelectorAll('section > .hw'), element => inspectLayout(element))
    // Per target, the SVG elements each scene actually drew (a fill scene draws nothing until measured).
    const scenes = Array.from(document.querySelectorAll('section > .hw'), element =>
      [...Array.from(element.querySelectorAll('svg[data-scene=true]'), svg => ({ path: svg.dataset.path ?? '', elements: svg.querySelectorAll('*').length })),
        // Charts also report how many text labels they measured and placed (ticks, legend, annotations).
        ...Array.from(element.querySelectorAll('.hw-chart'), chart => ({ path: chart.dataset.path ?? '', chart: true,
          elements: chart.querySelectorAll('svg *').length, labels: chart.querySelectorAll('text').length,
          marks: chart.querySelectorAll('[data-mark]').length, state: chart.dataset.state ?? null }))])
    // Doc 32: the smallest scene text each target draws, in CSS px. Scenes scale with their box, so their text can shrink.
    const sceneText = Array.from(document.querySelectorAll('section > .hw'), element => {
      let smallest = null
      for (const svg of element.querySelectorAll('svg[data-scene=true]')) {
        const scale = svg.getScreenCTM()?.a ?? 1
        for (const text of svg.querySelectorAll('text')) {
          const px = Math.round(parseFloat(text.getAttribute('font-size') ?? '0') * scale * 10) / 10
          if (px > 0 && (!smallest || px < smallest.px)) smallest = { path: svg.dataset.path ?? '', px }
        }
      }
      return smallest
    })
    root.unmount()
    document.querySelector('main')?.remove()
    return { reports, scenes, sceneText, renderMs }
  }
}

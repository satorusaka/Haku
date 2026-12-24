// The fit check's page (HAK-295 follow-up): the checked-out renderer, its styles and curated fonts, bundled into one
// script for a headless Chromium. It draws a widget at each target from its preview data and inspects every tile with
// the same inspector the display uses. Only the widget's JSON is evaluated, never author code.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { previewData } from '@haku/contracts/widgets'
import { Widget, collapsedContent, inspectLayout, previewResources, samplePhoto } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
import { fitNow, fitReports, fitSettings, longLabel, longPhoto } from '../src/widgets/fit/data.ts'

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))

/** Each element drawn at no size, once however many rows repeat it. */
const collapsed = (element, data) => [...new Map(collapsedContent(element, { names: data !== 'long' }).map(({ path, width, height, required }) =>
  [path, { path, available: { width, height }, required: { width: Math.max(width, required), height: Math.max(height, required) } }])).values()]

window.fitTargets = async ({ manifest, registry, footprint, data, targets }) => {
  const sample = previewData(manifest, footprint, registry)
  const drawn = fitReports(manifest, sample, registry, data)
  const resources = Object.fromEntries(Object.entries(previewResources(manifest, drawn, registry))
    .map(([alias, resource]) => [alias, data === 'long' ? { ...resource, label: longLabel } : resource]))
  const settings = fitSettings(manifest, sample.settings, data)
  const now = fitNow(manifest, sample.now, sample.timeZone, data)
  const main = document.body.appendChild(document.createElement('main'))
  const root = createRoot(main)
  flushSync(() => root.render(targets.map(({ variant, env }, index) =>
    <section key={index}>
      <Widget manifest={manifest} footprint={footprint} registry={registry} settings={settings} resources={resources}
        variant={variant} photo={data === 'long' ? { ...samplePhoto, ...longPhoto } : samplePhoto} env={{ ...env, now, timeZone: sample.timeZone, active: false }}
        resolveAsset={() => undefined} onIntent={async () => { throw Error('A fit check is read-only') }} />
    </section>)))
  await frame()
  await document.fonts.ready
  await frame()
  await frame()
  if (Array.from(document.fonts).some(font => font.status === 'error')) throw Error('Font unavailable')
  const reports = Array.from(main.querySelectorAll('section > .hw'), element => ({ ...inspectLayout(element), collapsed: collapsed(element, data) }))
  root.unmount()
  main.remove()
  return reports
}

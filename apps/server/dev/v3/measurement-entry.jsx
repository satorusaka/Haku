import { assetSource } from '../../../../packages/browser/src/v3/dev-assets.ts'
// Bundled from trusted source into the local measurement worker. No author code is evaluated.
import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'

const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
window.measureDevelopmentTargets = async ({ props, targets }) => {
  const root = createRoot(document.body.appendChild(document.createElement('main')))
  flushSync(() => root.render(targets.map(({ variant, env }, index) =>
    <section key={index}>
      <WidgetV3 resolveAsset={assetSource} {...props} variant={variant} env={env} onIntent={async () => { throw Error('Measurement is read-only') }} />
    </section>)))
  await frame()
  await document.fonts.ready
  await frame()
  await frame()
  if (Array.from(document.fonts).some(font => font.status === 'error')) throw Error('Font unavailable')
  const reports = Array.from(document.querySelectorAll('section > .hv3'), element => inspectLayout(element))
  root.unmount()
  return reports
}

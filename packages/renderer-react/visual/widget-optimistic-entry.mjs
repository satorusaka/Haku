import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = document.body.appendChild(document.createElement('main'))
const root = createRoot(host)
let props
window.intents = []
// A slow unit: takes each command after `ackMs` and reports it `reportMs` later; `fail` refuses the next command instead.
window.device = { ackMs: 300, reportMs: 2500, fail: false }
function draw() { flushSync(() => root.render(createElement(Widget, { ...props, onIntent }))) }
async function onIntent(intent) {
  window.intents.push({ at: performance.now(), ...intent })
  await new Promise(r => setTimeout(r, window.device.ackMs))
  if (window.device.fail) { window.device.fail = false; throw Object.assign(new Error('refused'), { code: 'REJECTED' }) }
  setTimeout(() => {
    const report = { ...props.resources[intent.input].report, ...intent.args }
    props = { ...props, resources: { ...props.resources, [intent.input]: { ...props.resources[intent.input], report } } }
    draw()
  }, window.device.reportMs)
}
window.mountTile = async json => { props = JSON.parse(json); draw(); await document.fonts.ready }

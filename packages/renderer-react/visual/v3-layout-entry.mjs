import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { WidgetV3, inspectLayout } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
const host = createRoot(document.body.appendChild(document.createElement('div')))
window.mount = props => flushSync(()=>host.render(createElement(WidgetV3,props)))
window.report = () => inspectLayout(document.querySelector('.hv3'))

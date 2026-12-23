import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Widget, inspectLayout } from '@haku/renderer-react/widgets'
import '@haku/renderer-react/widgets.css'
const host = createRoot(document.body.appendChild(document.createElement('div')))
window.mount = props => flushSync(()=>host.render(createElement(Widget,props)))
window.report = () => inspectLayout(document.querySelector('.hw'))

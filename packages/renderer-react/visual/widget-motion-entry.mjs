// Bundled into the motion proof page: mounts one widget and re-renders it with new settings.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Widget } from '../src/widgets/index.tsx'
import '../src/style.css'
import '../src/widgets/style.css'

let root
window.show = ({ manifest, footprint, env, settings, resources, registry }) => {
  if (!root) root = createRoot(document.getElementById('root'))
  root.render(createElement('div', { style: { width: env.width, height: env.height } },
    createElement(Widget, { manifest, footprint, resources: resources ?? {}, env, settings, registry: registry ?? {}, onIntent: async () => {} })))
}
window.reset = () => { root?.unmount(); root = undefined }

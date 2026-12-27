// Bundled into the page scroll proof: two pages of one widget in the display's own pager, with its swipes.
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Pager, usePaging } from '../../../apps/display/src/pager.tsx'
import { Widget } from '../src/widgets/index.tsx'
import '../../../apps/display/src/react-runtime.css'
import '../src/style.css'
import '../src/widgets/style.css'

const order = ['one', 'two']
function Pages({ manifest, registry, env, resources }) {
  const [position, setPosition] = useState(0)
  const paging = usePaging({ order, position, live: true, reducedMotion: false, navigate: setPosition })
  window.go = target => paging.goTo(target)
  window.jump = setPosition
  return h('main', { className: 'react-display', style: { position: 'fixed', inset: 0 }, ...paging.handlers },
    h(Pager, { ref: paging.pager, panes: paging.panes, order, motion: paging.motion, onSettled: paging.settled,
      render: view => h('div', { id: view, style: { width: env.width, height: env.height } }, h(Widget, { manifest, footprint: '4x4', resources, env, settings: {}, registry })) }))
}
const root = createRoot(document.getElementById('root'))
window.show = props => root.render(h(Pages, props))

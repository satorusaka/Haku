import { createRoot } from 'react-dom/client'
import '@haku/renderer-react/style.css'
import './react-runtime.css'
import { BackgroundsFixture } from './backgrounds-fixture.tsx'
import { ShaderThumbs } from './shader-thumbs.tsx'
import { SettingsFixture } from './settings-fixture.tsx'
import { CoversFixture } from './covers-fixture.tsx'
import { ToolbarFixture } from './toolbar-fixture.tsx'

// Widgets are reviewed in the widget lab (`npm run dev -- --mode v3`); this page keeps the display's own pieces.
// /display/fixture?toolbar draws the toolbar over a page of tiles (toolbar-fixture.tsx).
// /display/fixture?covers draws the cover gestures (covers-fixture.tsx).
// /display/fixture?settings draws the Settings page at the window's size; add &light, or &dialog for Unpair.
// /display/fixture?shaderThumbs draws the background presets Studio's picker shows; add &light.
// /display/fixture?backgrounds shows every background kind (HAK-127); add &light, &glass or &lowPower.
const params = new URLSearchParams(location.search)
createRoot(document.getElementById('app')!).render(params.has('toolbar') ? <ToolbarFixture light={params.has('light')} />
  : params.has('covers')
  ? <CoversFixture light={params.has('light')} resting={params.has('resting')} critical={params.has('critical')} motion={params.has('reduced') ? 'reduced' : 'full'} />
  : params.has('shaderThumbs') ? <ShaderThumbs appearance={params.has('light') ? 'light' : 'dark'} />
  : params.has('backgrounds')
  ? <BackgroundsFixture appearance={params.has('light') ? 'light' : 'dark'} surface={params.has('glass') ? 'glass' : 'solid'} lowPower={params.has('lowPower')} />
  : <SettingsFixture light={params.has('light')} dialog={params.has('dialog')} paged={params.has('paged')} backdrop={params.has('backdrop')} />)

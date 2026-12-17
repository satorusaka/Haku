import { createRoot } from 'react-dom/client'
import '@haku/renderer-react/style.css'
import './react-runtime.css'
import { BackgroundsFixture } from './backgrounds-fixture.tsx'
import { ShaderThumbs } from './shader-thumbs.tsx'
import { SettingsFixture } from './settings-fixture.tsx'

// Widgets are reviewed in the widget lab (`npm run dev -- --mode v3`); this page keeps the display's own pieces.
// /display/fixture?settings draws the Settings page at the window's size; add &light, or &dialog for Unpair.
// /display/fixture?shaderThumbs draws the background presets Studio's picker shows; add &light.
// /display/fixture?backgrounds shows every background kind (HAK-127); add &light, &glass or &lowPower.
const params = new URLSearchParams(location.search)
createRoot(document.getElementById('app')!).render(params.has('shaderThumbs') ? <ShaderThumbs appearance={params.has('light') ? 'light' : 'dark'} />
  : params.has('backgrounds')
  ? <BackgroundsFixture appearance={params.has('light') ? 'light' : 'dark'} surface={params.has('glass') ? 'glass' : 'solid'} lowPower={params.has('lowPower')} />
  : <SettingsFixture light={params.has('light')} dialog={params.has('dialog')} paged={params.has('paged')} backdrop={params.has('backdrop')} />)

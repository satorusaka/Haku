import { createRoot } from 'react-dom/client'
import { BackgroundsFixture, LightFixture, PrimitivesFixture, StyleMatrixFixture } from '@haku/renderer-react/fixture'
import '@haku/renderer-react/style.css'
import './react-runtime.css'

// /display/fixture?tags adds the status tag row (R20) beside the Kitchen light.
// /display/fixture?styles shows version 2 widgets in every display style (HAK-112); ?key=%23e8a33d picks the key colour.
const params = new URLSearchParams(location.search)
// /display/fixture?primitives shows the remaining version 2 primitives (HAK-113).
const keyColor = params.get('key') ?? undefined
// /display/fixture?backgrounds shows every background kind (HAK-127); add &light, &glass or &lowPower.
createRoot(document.getElementById('app')!).render(params.has('backgrounds')
  ? <BackgroundsFixture appearance={params.has('light') ? 'light' : 'dark'} surface={params.has('glass') ? 'glass' : 'solid'} lowPower={params.has('lowPower')} />
  : params.has('styles') ? <StyleMatrixFixture keyColor={keyColor} />
  : params.has('primitives') ? <PrimitivesFixture keyColor={keyColor} />
  : <LightFixture statusTags={params.has('tags')} />)

import { createRoot } from 'react-dom/client'
import { LightFixture, StyleMatrixFixture } from '@haku/renderer-react/fixture'
import '@haku/renderer-react/style.css'
import './react-runtime.css'

// /display/fixture?tags adds the status tag row (R20) beside the Kitchen light.
// /display/fixture?styles shows version 2 widgets in every display style (HAK-112); ?key=%23e8a33d picks the key colour.
const params = new URLSearchParams(location.search)
createRoot(document.getElementById('app')!).render(params.has('styles')
  ? <StyleMatrixFixture keyColor={params.get('key') ?? undefined} />
  : <LightFixture statusTags={params.has('tags')} />)

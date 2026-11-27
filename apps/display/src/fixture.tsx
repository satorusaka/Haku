import { createRoot } from 'react-dom/client'
import { LightFixture } from '@haku/renderer-react/fixture'
import '@haku/renderer-react/style.css'
import './react-runtime.css'

// /display/fixture?tags adds the status tag row (R20) beside the Kitchen light.
createRoot(document.getElementById('app')!).render(<LightFixture statusTags={new URLSearchParams(location.search).has('tags')} />)

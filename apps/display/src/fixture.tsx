import { createRoot } from 'react-dom/client'
import { LightFixture } from '@haku/renderer-react/fixture'
import '@haku/renderer-react/style.css'
import './react-runtime.css'

createRoot(document.getElementById('app')!).render(<LightFixture />)

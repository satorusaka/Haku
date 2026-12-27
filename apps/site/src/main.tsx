import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './coss.css'
import './site.css'
import { Site } from './site'

// Drawn afresh over the prerendered page rather than hydrated: the look and the widgets' sizes depend on the browser.
createRoot(document.getElementById('app')!).render(<Site />)

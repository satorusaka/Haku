import type { ReactNode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './coss.css'
import './site.css'

/** Starts a page of text. A build has its HTML in the file already; in development the page starts empty. */
export function mount(page: ReactNode) {
  const app = document.getElementById('app')!
  if (app.firstElementChild) hydrateRoot(app, page)
  else createRoot(app).render(page)
}

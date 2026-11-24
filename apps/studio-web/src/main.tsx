import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTheme, readTheme } from './theme.ts'
import './style.css'

applyTheme(readTheme())

const Kit = lazy(() => import('./kit.tsx').then(module => ({ default: module.Kit })))
const KitShell = lazy(() => import('./kit-shell.tsx').then(module => ({ default: module.KitShell })))
const KitTemplates = lazy(() => import('./kit-templates.tsx').then(module => ({ default: module.KitTemplates })))
const App = lazy(() => import('./app.tsx').then(module => ({ default: module.App })))
const path = location.pathname.slice(import.meta.env.BASE_URL.length)
const View = path === '__kit/shell' ? KitShell : path === '__kit/templates' ? KitTemplates : path === '__kit' ? Kit : App

const container = document.getElementById('root')
if (!container) throw new Error('Studio root is missing.')

createRoot(container).render(
  <StrictMode><Suspense><View /></Suspense></StrictMode>,
)

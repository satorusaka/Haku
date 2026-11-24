import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Kit } from './kit.tsx'
import { applyTheme, readTheme } from './theme.ts'
import './style.css'

applyTheme(readTheme())

const container = document.getElementById('root')
if (!container) throw new Error('Studio root is missing.')

createRoot(container).render(<StrictMode><Kit /></StrictMode>)

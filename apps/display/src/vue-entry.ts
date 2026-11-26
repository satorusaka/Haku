import { createApp } from 'vue'
import { FixtureDisplay } from '@haku/fixture'
import '@haku/renderer/style.css'
import { DisplayRuntime } from './DisplayRuntime.ts'
import './style.css'

const displayId = location.pathname.split('/').filter(Boolean).at(-1) ?? ''
if (import.meta.env.DEV || displayId === 'fixture') {
  createApp(FixtureDisplay, { fit: true }).mount('#app')
} else {
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/display/sw.js').catch(() => undefined)
  createApp(DisplayRuntime, { displayId }).mount('#app')
}

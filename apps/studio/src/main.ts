import { createApp, h } from 'vue'
import { FixtureDisplay } from '@haku/fixture'
import '@haku/renderer/style.css'
import { Studio } from './Studio.ts'
import './style.css'

const fixture = import.meta.env.DEV || location.pathname === '/studio/fixture'
createApp(fixture ? {
  render: () => h('main', { class: 'preview', 'aria-label': 'Studio preview' }, [
    h('header', { class: 'preview-header' }, [h('h1', 'Studio preview'), h('p', 'Simulated light control · 800 × 480')]),
    h(FixtureDisplay),
  ]),
} : Studio).mount('#app')

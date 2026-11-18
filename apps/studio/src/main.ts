import { createApp, h } from 'vue'
import { FixtureDisplay } from '@haku/fixture'
import '@haku/fixture/style.css'
import './style.css'

createApp({
  render: () => h('main', { class: 'preview', 'aria-label': 'Studio preview' }, [
    h('header', { class: 'preview-header' }, [
      h('h1', 'Studio preview'),
      h('p', 'Simulated light control · 800 × 480'),
    ]),
    h(FixtureDisplay),
  ]),
}).mount('#app')

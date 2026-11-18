import { createApp } from 'vue'
import { FixtureDisplay } from '@haku/fixture'
import '@haku/fixture/style.css'
import './style.css'

createApp(FixtureDisplay, { fit: true }).mount('#app')

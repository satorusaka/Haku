import { defineExtension } from 'haku-sdk/extension'
import widget from './src/widget.ts'

export default defineExtension({
  id: 'demo.air-quality',
  title: 'Air quality',
  description: 'Fine dust in the air around your home.',
  icon: 'air',
  repository: 'demo/haku-air-quality',
  version: '1.0.0',
  haku: '0.2.0',
  widgets: [widget],
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 900,
    network: [{ host: 'air-quality-api.open-meteo.com', purpose: 'Air quality' }],
    // Coarse is rounded to about a kilometre. The Owner sees this before they install the extension.
    location: { precision: 'coarse', purpose: 'The air around your home' },
  },
})

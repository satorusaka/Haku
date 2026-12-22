import { defineExtension } from 'haku-sdk/extension'

export default defineExtension({
  id: 'haku.open-meteo',
  title: 'Weather',
  description: 'The weather where you live, from Open-Meteo.',
  icon: 'partly_cloudy_day',
  credit: { label: 'Open-Meteo', url: 'https://open-meteo.com/' },
  repository: 'satorusaka/haku',
  version: '1.0.0',
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 900,
    network: [{ host: 'api.open-meteo.com', purpose: 'Weather forecasts' }],
    location: { precision: 'coarse', purpose: 'The weather around your home' },
  },
})

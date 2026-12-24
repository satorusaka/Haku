import { homeAssistantSettings } from '@haku/contracts'
import { defineExtension } from 'haku-sdk/extension'

const windows = ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'] as const

export default defineExtension({
  id: 'haku.home-assistant',
  title: 'Home Assistant',
  description: 'Lights, climate, media, sensors and calendars from your Home Assistant server.',
  icon: 'home',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku',
  version: '1.0.0',
  haku: '0.2.0',
  settings: [
    { key: 'url', label: 'Address', type: 'address', placeholder: 'http://192.168.1.20:8123', maxLength: 512 },
    { key: 'token', label: 'Long-lived access token', help: 'Create one under Security in your Home Assistant profile.', secret: true, required: false, maxLength: 512 },
    ...homeAssistantSettings,
  ],
  apiKey: { setting: 'token', create: { setting: 'url', path: '/profile/security' } },
  runtime: {
    module: 'src/module.ts',
    live: 'used',
    // Calendars and forecasts, which Home Assistant doesn't push.
    refreshSeconds: 300,
    actions: true,
    calendar: true,
    local: [{ setting: 'url', protocols: ['http', 'https', 'ws', 'wss'], purpose: 'Shows and controls your devices' }],
    sendTo: { token: ['local:url'] },
    oauth: {
      provider: 'Home Assistant', address: 'url', authorizeUrl: '/auth/authorize', tokenUrl: '/auth/token', revokeUrl: '/auth/revoke',
      clientId: 'haku:address', sendTo: ['local:url'], purpose: 'Shows and controls your devices',
    },
    // The recorder's own rows and statistics.
    history: [
      { kind: 'sample', windows: [...windows], resolutions: ['raw', 'minute'], maxItems: 400 },
      { kind: 'envelope', windows: [...windows], resolutions: ['minute', 'hour', 'day'], maxItems: 64 },
      { kind: 'delta', windows: [...windows], resolutions: ['minute', 'hour', 'day'], maxItems: 168 },
      { kind: 'state', windows: [...windows], resolutions: ['raw'], maxItems: 200 },
    ],
  },
})

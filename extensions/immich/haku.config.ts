import { defineExtension } from 'haku-sdk/extension'
import { library } from './src/capability.ts'
import { complications } from './src/complications.ts'
import { widgets } from './src/widgets.ts'

export default defineExtension({
  id: 'haku.immich',
  title: 'Immich',
  description: 'Photo backgrounds and library stats from your own Immich server.',
  icon: 'photo_library',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku',
  version: '1.2.0',
  haku: '0.3.0',
  widgets,
  complications,
  capabilities: [library],
  settings: [
    { key: 'address', label: 'Server address', type: 'address' },
    { key: 'apiKey', label: 'API key', secret: true },
    { key: 'sharedAlbums', label: 'Shared albums', type: 'toggle', default: true, required: false },
  ],
  apiKey: { setting: 'apiKey', create: { setting: 'address', path: '/user-settings?isOpen=api-keys' } },
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 3600,
    local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Shows and counts your photos' }],
    sendTo: { apiKey: ['local:address'] },
    photos: { picks: ['favourites', 'on-this-day', 'all', 'album', 'person', 'tag', 'photo'], search: true },
  },
})

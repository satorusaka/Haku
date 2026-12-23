import { defineExtension } from 'haku-sdk/extension'
import widget from './src/widget.ts'

export default defineExtension({
  id: 'demo.read-later',
  title: 'Read later',
  description: 'How many saved articles are waiting on your own server.',
  icon: 'bookmark',
  repository: 'demo/haku-read-later',
  version: '1.0.0',
  haku: '0.2.0',
  widgets: [widget],
  settings: [
    { key: 'address', label: 'Server address', type: 'address' },
    { key: 'apiKey', label: 'API key', secret: true },
  ],
  // The connection signs in with this key. Studio links to the page that creates one, on the Owner's own server.
  apiKey: { setting: 'apiKey', create: { setting: 'address', path: '/settings/api-keys' } },
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 300,
    local: [{ setting: 'address', protocols: ['http', 'https'], purpose: 'Counts your saved articles' }],
    // The key goes to that server and nowhere else.
    sendTo: { apiKey: ['local:address'] },
  },
})

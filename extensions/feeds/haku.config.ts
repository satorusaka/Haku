import { defineExtension } from 'haku-sdk/extension'
import { headlines } from './src/capability.ts'
import { widgets } from './src/widgets.ts'

export default defineExtension({
  id: 'haku.feeds',
  title: 'Feeds',
  description: 'Headlines from news sites and blogs, by RSS.',
  icon: 'rss_feed',
  repository: 'satorusaka/haku',
  version: '1.0.0',
  haku: '0.2.0',
  widgets,
  capabilities: [headlines],
  settings: [{
    key: 'feeds', label: 'Feeds', help: 'Haku only reads it.', type: 'addresses', maxItems: 20,
    addresses: { item: 'feed', guides: [
      { title: 'RSS or Atom', field: 'Feed link', steps: [
        'Open the site and look for **RSS** or **Feed**, often at the bottom',
        'Copy that link',
      ] },
    ] },
  }],
  runtime: {
    module: 'src/module.ts',
    // Each feed is asked every 15 minutes, a few at a time.
    refreshSeconds: 300,
    addresses: [{ setting: 'feeds', purpose: 'Shows your feeds' }],
    pictures: { purpose: 'Shows the pictures in your feeds' },
  },
})

import { defineExtension } from 'haku-sdk/extension'

export default defineExtension({
  id: 'haku.todoist',
  title: 'Todoist',
  description: 'Your Todoist projects as to-do lists you can tick off.',
  icon: 'checklist',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku',
  version: '1.0.0',
  haku: '0.3.0',
  settings: [
    { key: 'token', label: 'API token', help: 'In Todoist under Settings, Integrations, Developer.', secret: true },
  ],
  apiKey: { setting: 'token', create: { url: 'https://app.todoist.com/app/settings/integrations/developer' } },
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 15,
    actions: true,
    network: [{ host: 'api.todoist.com', purpose: 'Your projects and tasks' }],
    sendTo: { token: ['api.todoist.com'] },
  },
})

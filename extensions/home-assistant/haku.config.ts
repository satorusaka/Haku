import { defineExtension } from 'haku-sdk/extension'

const windows = ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'] as const
/** The kinds of entity the Owner can switch off (HAK-390). src/settings.ts has the domains each covers. */
const kinds = [
  { key: 'kindLights', icon: 'lightbulb', label: 'Lights' },
  { key: 'kindSwitches', icon: 'toggle_on', label: 'Switches and controls' },
  { key: 'kindFans', icon: 'mode_fan', label: 'Fans' },
  { key: 'kindClimate', icon: 'thermostat', label: 'Climate' },
  { key: 'kindCovers', icon: 'blinds', label: 'Covers' },
  { key: 'kindMedia', icon: 'speaker', label: 'Media players' },
  { key: 'kindSensors', icon: 'sensors', label: 'Sensors' },
  { key: 'kindCalendars', icon: 'calendar_month', label: 'Calendars' },
  { key: 'kindTasks', icon: 'checklist', label: 'To-do lists' },
  { key: 'kindWeather', icon: 'partly_cloudy_day', label: 'Weather' },
] as const

export default defineExtension({
  id: 'haku.home-assistant',
  title: 'Home Assistant',
  description: 'Lights, climate, media, sensors, calendars and to-do lists from your Home Assistant server.',
  icon: 'home',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku',
  version: '1.0.0',
  haku: '0.3.0',
  settings: [
    { key: 'url', label: 'Address', type: 'address', placeholder: 'http://192.168.1.20:8123', maxLength: 512 },
    { key: 'token', label: 'Long-lived access token', help: 'Create one under Security in your Home Assistant profile.', secret: true, required: false, maxLength: 512 },
    {
      key: 'bringIn', icon: 'filter_alt', label: 'Bring in', type: 'choice', required: false, section: 'What Haku brings in', default: 'everything',
      options: [{ value: 'everything', label: 'Everything' }, { value: 'areas', label: 'Chosen areas' }, { value: 'labels', label: 'Chosen labels' }],
    },
    { key: 'areas', label: 'Areas', type: 'choices', required: false, section: 'What Haku brings in', maxItems: 50, placeholder: 'Add an area', visibleWhen: { key: 'bringIn', equals: 'areas' } },
    { key: 'labels', label: 'Labels', type: 'choices', required: false, section: 'What Haku brings in', maxItems: 50, placeholder: 'Add a label', visibleWhen: { key: 'bringIn', equals: 'labels' } },
    ...kinds.map(kind => ({ key: kind.key, icon: kind.icon, label: kind.label, type: 'toggle' as const, required: false, section: 'Kinds', default: true })),
    { key: 'include', label: 'Also bring in', type: 'choices', required: false, section: 'Entities', maxItems: 50, placeholder: 'Add an entity' },
    { key: 'exclude', label: 'Leave out', type: 'choices', required: false, section: 'Entities', maxItems: 50, placeholder: 'Leave out an entity' },
    { key: 'hidden', icon: 'visibility_off', label: 'Hidden sensors', type: 'toggle', required: false, section: 'Entities', default: false },
    { key: 'diagnostic', icon: 'build', label: 'Diagnostic and config sensors', type: 'toggle', required: false, section: 'Entities', default: false },
    {
      key: 'names', icon: 'label', label: 'Names', type: 'choice', required: false, section: 'Names', default: 'name',
      options: [{ value: 'name', label: 'Entity name' }, { value: 'area', label: 'Area · name' }],
    },
    {
      key: 'calendarDays', icon: 'event_upcoming', label: 'Read ahead', type: 'choice', required: false, section: 'Calendars', default: '7',
      options: [{ value: '7', label: '1 week' }, { value: '14', label: '2 weeks' }, { value: '31', label: '1 month' }, { value: '92', label: '3 months' }],
    },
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

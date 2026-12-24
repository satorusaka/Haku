import { healthWidget } from './haku-health.ts'

// Integrations (HAK-607): which of Haku's connections work, as haku.integrations.v1. The names are made up.
export default healthWidget('demo.haku-integrations', 'haku.integrations.v1', {
  title: 'Integrations', icon: 'hub', good: 'working', bad: 'not working', allGood: 'All working', none: 'None yet',
}, [
  { icon: 'photo_library', name: 'Immich', detail: 'Can’t be reached', state: 'down', word: 'Offline', since: '2026-12-12T01:55:30Z' },
  { icon: 'dns', name: 'Beszel', detail: 'Its sign-in was refused', state: 'warn', word: 'Sign in again', since: '2026-12-11T22:09:30Z' },
  { icon: 'home', name: 'Home Assistant', detail: '214 resources', state: 'ok', word: 'Connected', since: null },
  { icon: 'calendar_month', name: 'iCloud', detail: '5 calendars', state: 'ok', word: 'Connected', since: null },
  { icon: 'directions_bus', name: 'SG Bus Arrivals', detail: '4 resources', state: 'ok', word: 'Connected', since: null },
  { icon: 'partly_cloudy_day', name: 'Weather', detail: '1 resource', state: 'ok', word: 'Connected', since: null },
])

import { healthWidget } from './haku-health.ts'

// Displays (HAK-607): which paired screens are online and what they show, as haku.displays.v1. The names are made up.
export default healthWidget('demo.haku-displays', 'haku.displays.v1', {
  title: 'Displays', icon: 'tv_displays', good: 'online', bad: 'offline', allGood: 'All online', none: 'None paired',
}, [
  { icon: 'tv_displays', name: 'Bedroom', detail: 'Last showed Clock', state: 'down', word: 'Offline', since: '2026-12-11T23:59:30Z' },
  { icon: 'tv_displays', name: 'Kitchen', detail: 'Showing Home', state: 'ok', word: 'Online', since: null },
  { icon: 'tv_displays', name: 'Living room', detail: 'Showing Now playing', state: 'ok', word: 'Online', since: null },
  { icon: 'tv_displays', name: 'Study', detail: 'Showing Servers', state: 'ok', word: 'Online', since: null },
])

// What each picture on the pages about integrations shows: widgets by the end of their key, with a size and, where the
// preview needs it, settings. They fill a grid of 8 columns in this order.
export const boards = {
  weather: { tiles: [['haku.forecast', '4x4'], ['haku.weather-today', '4x2'], ['haku.weather', '2x2'], ['haku.daily', '2x2']] },
  calendar: { tiles: [['haku.up-next', '4x4'], ['haku.month', '4x4'], ['haku.week', '8x3']] },
  'home-assistant': { tiles: [['haku.climate', '4x4'], ['haku.lamp', '4x2'], ['haku.to-do', '4x2'], ['haku.cover', '4x1'], ['haku.fan', '2x1'], ['haku.switch', '2x1'], ['haku.sensor-graph', '4x2'], ['haku.usage-bars', '4x2']] },
  immich: { extension: 'extensions/immich', tiles: [['library', '4x4'], ['months', '4x2'], ['library', '2x2'], ['months', '2x2']] },
  feeds: { extension: 'extensions/feeds', tiles: [['top', '4x4'], ['headlines', '4x4'], ['top', '4x2'], ['headlines', '4x2']] },
  todoist: { tiles: [['haku.to-do', '4x4', { show: 0 }], ['haku.shopping', '4x4'], ['haku.to-do', '4x2'], ['haku.shopping', '4x2']] },
  'adguard-home': { extension: 'haku-adguard-home', tiles: [['protection', '4x2'], ['top', '4x4'], ['blocked', '4x4'], ['recent', '4x2']] },
  arcane: { extension: 'haku-arcane', tiles: [['updates', '4x4'], ['overview', '4x4'], ['stacks', '4x4'], ['container', '4x2'], ['updates', '2x2'], ['container', '2x2']] },
  beszel: { extension: 'haku-beszel', tiles: [['servers', '4x4'], ['server', '4x2'], ['containers', '4x2']] },
  emby: { extension: 'haku-emby', tiles: [['watching', '4x4'], ['continue', '4x2'], ['recent', '4x2'], ['library', '4x2'], ['continue', '2x2'], ['recent', '2x2']] },
  jellyfin: { extension: 'haku-jellyfin', tiles: [['watching', '4x4'], ['continue', '4x2'], ['recent', '4x2'], ['library', '4x2'], ['continue', '2x2'], ['recent', '2x2']] },
  plex: { extension: 'haku-plex', tiles: [['watching', '4x4'], ['continue', '4x2'], ['recent', '4x2'], ['library', '4x2'], ['continue', '2x2'], ['recent', '2x2']] },
  'music-assistant': { extension: 'haku-music-assistant', tiles: [['up-next', '4x4'], ['library', '4x4'], ['speakers', '4x4'], ['listening', '4x4'], ['play-here', '4x2'], ['up-next', '4x2']] },
  'music-assistant-page': { extension: 'haku-music-assistant', page: { key: 'page' } },
  qui: { extension: 'haku-qui', tiles: [['downloads', '4x4', { control: true }], ['speed', '4x4'], ['finished', '4x4'], ['clients', '4x4']] },
  seerr: { extension: 'haku-seerr', tiles: [['pending', '4x4', { allow: true }], ['way', '4x4'], ['recent', '4x4'], ['stats', '4x4'], ['trending', '4x2', { allow: true }], ['problems', '4x2']] },
  synology: { extension: 'haku-synology', tiles: [['nas', '4x4'], ['storage', '4x4'], ['drives', '4x4'], ['backups', '4x4']] },
  'uptime-kuma': { extension: 'haku-uptime-kuma', tiles: [['heartbeats', '4x4'], ['headline', '4x2'], ['service', '4x2'], ['incidents', '4x2'], ['headline', '2x2'], ['service', '2x2']] },
  'singapore-buses': { extension: 'haku-sg-bus-arrivals', tiles: [['arrivals', '4x4'], ['departures', '4x4'], ['favourites', '4x2'], ['departures', '4x2']] },
  'singapore-trains': { extension: 'haku-sg-bus-arrivals', tiles: [['trains', '4x4'], ['trainmap', '4x4'], ['trainstatus', '4x2'], ['trainstatus', '2x2'], ['trainmap', '2x2']] },
}

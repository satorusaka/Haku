// How the Extensions page arranges what it knows. An extension that is new since the last build goes under More.
export const subjects: [name: string, slugs: string[]][] = [
  ['Home', ['home-assistant', 'open-meteo', 'calendar-links', 'feeds', 'todoist', 'sgbus']],
  ['Media and photos', ['plex', 'jellyfin', 'emby', 'seerr', 'music-assistant', 'immich', 'anilist']],
  ['Servers and network', ['beszel', 'kuma', 'arcane', 'synology', 'adguard-home', 'qui']],
]
/** The widget to show first, where that isn't an extension's own first one. */
export const faces: Record<string, string> = {
  feeds: 'feeds.top', immich: 'immich.library', 'adguard-home': '~adguard-home.protection', anilist: '~anilist.next', arcane: '~arcane.updates',
  beszel: '~beszel.server', emby: '~emby.continue', jellyfin: '~jellyfin.watching', 'music-assistant': '~music-assistant.library', plex: '~plex.recent',
  qui: '~qui.downloads', seerr: '~seerr.pending', synology: '~synology.nas', kuma: '~kuma.heartbeats', sgbus: '~sgbus.arrivals',
}
/** Extensions without widgets of their own fill these of Haku's. */
export const fills: Record<string, string[]> = {
  'home-assistant': ['climate', 'lamp', 'fan', 'media', 'blind', 'garage', 'sensor-graph', 'to-do'],
  'open-meteo': ['weather', 'weather-today', 'hourly', 'daily'],
  'calendar-links': ['up-next', 'month', 'week', 'shopping'],
  todoist: ['to-do', 'shopping'],
}
/** Guides in the documentation that aren't named after the extension. */
export const guides: Record<string, string> = { kuma: 'uptime-kuma', 'open-meteo': 'weather', 'calendar-links': 'calendar', sgbus: 'singapore' }

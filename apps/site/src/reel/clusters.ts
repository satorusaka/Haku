// A cluster of widgets for each extension: a few arrangements of one 6 by 4 grid, and the light behind them. Every widget is
// in at least one of them.
import { song, type Tile } from '../haku'

type At = Tile['at']
/** `page`: a Full Page widget over the whole board. `grow`: reports that arrive once it is on show, so its bars grow. */
export type Piece = Omit<Tile, 'at' | 'id'> & { at: At; page?: boolean; grow?: Record<string, object> }
type Face = { name: string; logo?: string; hues: [number, number, number, number] }
/** `from`: the extensions it draws, when it has more than its own. `faces`: each arrangement's name and light, when they differ. */
export type Cluster = Face & { grids: Record<string, Piece>[]; from?: string[]; faces?: Face[] }

const at = (w: string, col: number, row: number, cols: number, rows: number, more: Partial<Piece> = {}): Piece => ({ w, at: [col, row, cols, rows], ...more })

const second = { server: { name: 'nas', cpu: 8, memory: 41, disk: 71, temperature: 44, uptime: 96 } }

const plex: Face = { name: 'Plex', logo: 'plex', hues: [85, 60, 100, 40] },
  jellyfin: Face = { name: 'Jellyfin', logo: 'jellyfin', hues: [300, 240, 280, 220] },
  emby: Face = { name: 'Emby', logo: 'emby', hues: [145, 180, 120, 100] }

export const clusters: Record<string, Cluster> = {
  'home-assistant': {
    name: 'Home Assistant', logo: 'home-assistant', hues: [230, 80, 200, 40],
    grids: [
      { climate: at('climate', 0, 0, 4, 2), fan: at('fan', 4, 0, 2, 2), lamp: at('lamp', 0, 2, 2, 2), garage: at('garage', 2, 2, 2, 2), blind: at('blind', 4, 2, 2, 2) },
      { lamp: at('lamp', 0, 0, 2, 4), climate: at('climate', 2, 0, 4, 2), graph: at('sensor-graph', 2, 2, 4, 2) },
      { media: at('media', 0, 0, 4, 4, { report: song(4) }), fan: at('fan', 4, 0, 2, 2), todo: at('to-do', 4, 2, 2, 2) },
    ],
  },
  'open-meteo': {
    name: 'Weather', hues: [230, 90, 210, 60],
    grids: [
      { weather: at('weather', 0, 0, 2, 2), hourly: at('hourly', 2, 0, 4, 2), daily: at('daily', 0, 2, 6, 2) },
      { hourly: at('hourly', 0, 0, 4, 2), weather: at('weather', 0, 2, 4, 2), daily: at('daily', 4, 0, 2, 4) },
    ],
  },
  'calendar-links': {
    name: 'Calendar', hues: [20, 260, 50, 330],
    grids: [
      { next: at('up-next', 0, 0, 2, 4, { days: true }), month: at('month', 2, 0, 4, 4, { days: true }) },
      { week: at('week', 0, 0, 6, 2), next: at('up-next', 0, 2, 4, 2, { days: true }), month: at('month', 4, 2, 2, 2, { days: true }) },
      { month: at('month', 0, 0, 3, 2, { days: true }), next: at('up-next', 0, 2, 3, 2, { days: true }), shopping: at('shopping', 3, 0, 3, 4) },
    ],
  },
  feeds: {
    name: 'Feeds', hues: [50, 20, 90, 340],
    grids: [
      { top: at('feeds.top', 0, 0, 4, 4), news: at('feeds.headlines', 4, 0, 2, 4) },
      { latest: at('feeds.latest', 0, 0, 4, 1), news: at('feeds.headlines', 0, 1, 4, 3), top: at('feeds.top', 4, 0, 2, 2), photo: at('photos', 4, 2, 2, 2) },
    ],
  },
  immich: {
    name: 'Immich', logo: 'immich', hues: [330, 90, 260, 150],
    grids: [
      { library: at('immich.library', 0, 0, 4, 4), months: at('immich.months', 4, 0, 2, 2), photos: at('photos', 4, 2, 2, 2) },
      { photos: at('photos', 0, 0, 4, 4), months: at('immich.months', 4, 0, 2, 2), library: at('immich.library', 4, 2, 2, 2) },
    ],
  },
  todoist: {
    name: 'Todoist', logo: 'todoist', hues: [30, 60, 15, 90],
    grids: [
      { todo: at('to-do', 0, 0, 3, 4), shopping: at('shopping', 3, 0, 3, 4) },
      { todo: at('to-do', 0, 0, 6, 2), shopping: at('shopping', 0, 2, 6, 2) },
    ],
  },
  // Their widgets are the same four, so they share a film: one arrangement each.
  'media-servers': {
    ...plex, from: ['plex', 'jellyfin', 'emby'], faces: [plex, jellyfin, jellyfin, emby],
    grids: [
      { recent: at('~plex.recent', 0, 0, 4, 2), library: at('~plex.library', 4, 0, 2, 2), watching: at('~plex.watching', 0, 2, 2, 2), next: at('~plex.continue', 2, 2, 4, 2) },
      { jWatching: at('~jellyfin.watching', 0, 0, 4, 4), jNext: at('~jellyfin.continue', 4, 0, 2, 2), jLibrary: at('~jellyfin.library', 4, 2, 2, 2) },
      { jNext: at('~jellyfin.continue', 0, 0, 4, 2), jLibrary: at('~jellyfin.library', 4, 0, 2, 2), jWatching: at('~jellyfin.watching', 0, 2, 2, 2), jRecent: at('~jellyfin.recent', 2, 2, 4, 2) },
      { eLibrary: at('~emby.library', 0, 0, 2, 2), eRecent: at('~emby.recent', 2, 0, 4, 2), eNext: at('~emby.continue', 0, 2, 4, 2), eWatching: at('~emby.watching', 4, 2, 2, 2) },
    ],
  },
  seerr: {
    name: 'Seerr', logo: 'seerr', hues: [280, 310, 250, 340],
    grids: [
      { pending: at('~seerr.pending', 0, 0, 4, 2), stats: at('~seerr.stats', 4, 0, 2, 2), way: at('~seerr.way', 0, 2, 2, 2), trending: at('~seerr.trending', 2, 2, 4, 2) },
      { problems: at('~seerr.problems', 0, 0, 2, 2), recent: at('~seerr.recent', 0, 2, 2, 2), trending: at('~seerr.trending', 2, 0, 4, 4) },
    ],
  },
  'music-assistant': {
    name: 'Music Assistant', logo: 'music-assistant', hues: [220, 190, 250, 300],
    grids: [
      { library: at('~music-assistant.library', 0, 0, 2, 4), queue: at('~music-assistant.up-next', 2, 0, 4, 2), speakers: at('~music-assistant.speakers', 2, 2, 4, 2) },
      { library: at('~music-assistant.library', 0, 0, 4, 2), listening: at('~music-assistant.listening', 0, 2, 4, 2), queue: at('~music-assistant.up-next', 4, 0, 2, 4) },
      { here: at('~music-assistant.play-here', 0, 0, 4, 2), listening: at('~music-assistant.listening', 4, 0, 2, 2), queue: at('~music-assistant.up-next', 0, 2, 2, 2), speakers: at('~music-assistant.speakers', 2, 2, 4, 2) },
      { page: at('~music-assistant.page', 0, 0, 6, 4, { page: true }) },
    ],
  },
  anilist: {
    name: 'AniList', logo: 'anilist', hues: [235, 200, 260, 330],
    grids: [
      { shelf: at('~anilist.shelf', 0, 0, 4, 2), next: at('~anilist.next', 4, 0, 2, 2), progress: at('~anilist.progress', 0, 2, 2, 2), schedule: at('~anilist.schedule', 2, 2, 4, 2) },
      { next: at('~anilist.next', 0, 0, 2, 2), stats: at('~anilist.stats', 0, 2, 2, 2), pick: at('~anilist.pick', 2, 0, 4, 4) },
      { activity: at('~anilist.activity', 0, 0, 4, 2), soon: at('~anilist.soon', 4, 0, 2, 2), friends: at('~anilist.friends', 0, 2, 2, 2), titles: at('~anilist.titles', 2, 2, 4, 2) },
      { updates: at('~anilist.updates', 0, 0, 4, 2), titles: at('~anilist.titles', 4, 0, 2, 2), birthdays: at('~anilist.birthdays', 0, 2, 2, 2), friends: at('~anilist.friends', 2, 2, 4, 2) },
    ],
  },
  beszel: {
    name: 'Beszel', logo: 'beszel', hues: [160, 200, 140, 230],
    grids: [
      { server: at('~beszel.server', 0, 0, 2, 2), servers: at('~beszel.servers', 2, 0, 4, 2), containers: at('~beszel.containers', 0, 2, 4, 2), nas: at('~beszel.server', 4, 2, 2, 2, { report: second }) },
      { containers: at('~beszel.containers', 0, 0, 4, 4), server: at('~beszel.server', 4, 0, 2, 2), nas: at('~beszel.server', 4, 2, 2, 2, { report: second }) },
    ],
  },
  kuma: {
    name: 'Uptime Kuma', logo: 'kuma', hues: [150, 130, 175, 90],
    grids: [
      { headline: at('~kuma.headline', 0, 0, 2, 2), beats: at('~kuma.heartbeats', 2, 0, 4, 2), incidents: at('~kuma.incidents', 0, 2, 4, 2), service: at('~kuma.service', 4, 2, 2, 2) },
      { beats: at('~kuma.heartbeats', 0, 0, 4, 4), headline: at('~kuma.headline', 4, 0, 2, 2), service: at('~kuma.service', 4, 2, 2, 2) },
    ],
  },
  arcane: {
    name: 'Arcane', logo: 'arcane', hues: [300, 270, 330, 240],
    grids: [
      { overview: at('~arcane.overview', 0, 0, 4, 2), container: at('~arcane.container', 4, 0, 2, 2), stacks: at('~arcane.stacks', 0, 2, 2, 2), updates: at('~arcane.updates', 2, 2, 4, 2) },
      { updates: at('~arcane.updates', 0, 0, 4, 4), container: at('~arcane.container', 4, 0, 2, 2), stacks: at('~arcane.stacks', 4, 2, 2, 2) },
    ],
  },
  synology: {
    name: 'Synology', hues: [240, 210, 260, 180],
    grids: [
      { nas: at('~synology.nas', 0, 0, 4, 2), storage: at('~synology.storage', 4, 0, 2, 2), drives: at('~synology.drives', 0, 2, 2, 2), backups: at('~synology.backups', 2, 2, 4, 2) },
      { storage: at('~synology.storage', 0, 0, 4, 4), nas: at('~synology.nas', 4, 0, 2, 2), drives: at('~synology.drives', 4, 2, 2, 2) },
    ],
  },
  'adguard-home': {
    name: 'AdGuard Home', logo: 'adguard-home', hues: [150, 170, 120, 200],
    grids: [
      { top: at('~adguard-home.top', 0, 0, 4, 4), protection: at('~adguard-home.protection', 4, 0, 2, 2), blocked: at('~adguard-home.blocked', 4, 2, 2, 2) },
      { protection: at('~adguard-home.protection', 0, 0, 2, 2), blocked: at('~adguard-home.blocked', 0, 2, 2, 2), recent: at('~adguard-home.recent', 2, 0, 4, 4) },
    ],
  },
  qui: {
    name: 'qui', logo: 'qui', hues: [250, 280, 220, 200],
    grids: [
      { speed: at('~qui.speed', 0, 0, 4, 2), clients: at('~qui.clients', 4, 0, 2, 2), finished: at('~qui.finished', 0, 2, 2, 2), downloads: at('~qui.downloads', 2, 2, 4, 2) },
      { downloads: at('~qui.downloads', 0, 0, 4, 4), speed: at('~qui.speed', 4, 0, 2, 2), finished: at('~qui.finished', 4, 2, 2, 2) },
    ],
  },
  sgbus: {
    name: 'Singapore', logo: 'sgbus', hues: [20, 145, 350, 80],
    grids: [
      { arrivals: at('~sgbus.arrivals', 0, 0, 4, 4), status: at('~sgbus.trainstatus', 4, 0, 2, 2), favourites: at('~sgbus.favourites', 4, 2, 2, 2) },
      { favourites: at('~sgbus.favourites', 0, 0, 2, 2), status: at('~sgbus.trainstatus', 0, 2, 2, 2), map: at('~sgbus.trainmap', 2, 0, 4, 4) },
      { departures: at('~sgbus.departures', 0, 0, 2, 4), trains: at('~sgbus.trains', 2, 0, 4, 4) },
    ],
  },
}

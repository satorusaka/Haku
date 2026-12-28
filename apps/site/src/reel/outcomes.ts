// What a press leads to, for buttons whose services the site's sample household doesn't play.
import { manifests, setReport } from '../haku'

const outcomes: Record<string, [tile: string, widget: string, change: (reports: any) => void]> = {
  speaker: ['speakers', 'music-assistant.speakers', ({ group }) => {
    group.rows[0].member2 = group.speakers[1].member = true
    group.together = 3
  }],
  here: ['here', 'music-assistant.play-here', ({ elsewhere }) => elsewhere.items.shift()],
  next: ['page', 'music-assistant.page', ({ page }) => {
    const [, song] = page.items.splice(0, 2)
    Object.assign(page, { title: song.title, artist: song.artist, album: song.title, artwork: song.picture, position: 0, duration: 241, liked: false })
  }],
  requested: ['trending', 'seerr.trending', ({ trending }) => Object.assign(trending.items[0], { note: 'On the way', state: 'approved' })],
  watched: ['progress', 'anilist.progress', ({ progress }) => Object.assign(progress.items[0], { mark: '0:11', next: 'Ep 11', note: 'Ep 11 next · 1 behind', percent: 83 })],
  another: ['pick', 'anilist.pick', ({ pick }) => Object.assign(pick, {
    title: 'Night Ferry', detail: 'TV · 24 episodes · Mystery', score: '87%', poster: 'pic:japan-tokyo-tower', items: [{ id: '2', ready: true }],
    about: 'The last boat of the night never carries quite the passengers who bought tickets, and its new purser has begun to keep a list.',
  })],
}
export function outcome(name: string) {
  const [tile, widget, change] = outcomes[name]!
  const reports = structuredClone(manifests['satorusaka.' + widget].preview.reports)
  change(reports)
  for (const [alias, report] of Object.entries(reports)) setReport(tile, alias, report as object)
}

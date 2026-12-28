import { concat, defineComplication, fmt, iconWhen, input } from 'haku-sdk/widgets'
import { moment, song } from './samples.ts'

// The song or programme that plays, after who it is by.
const player = input('player', 'media.playback.v1')
const title = player.field('title'), artist = player.field('artist')
const playing = [{ any: (['playing', 'paused'] as const).map(state => ({ field: player.field('state'), equals: state })) }, { field: title, present: true }]
const by = fmt.when([{ field: artist, present: true }], artist)

export default defineComplication({
  key: 'haku.now-playing-reading', release: '1.0.0', title: 'Now playing', shape: 'inline', inputs: [player],
  content: {
    icon: iconWhen([{ field: player.field('state'), equals: 'paused' }], 'pause', 'music_note'),
    text: fmt.when(playing, title, 'Nothing playing'), label: fmt.when(playing, by),
    spoken: fmt.when(playing, concat('Playing ', title), 'Nothing playing'), short: 'Music',
  },
  preview: { ...moment, reports: { player: song } },
})

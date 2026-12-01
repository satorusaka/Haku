import { and, bind, Button, Caption, defineWidget, eq, fallback, HStack, Icon, Image, not, setting, Spacer, templates, Text, Title, VStack } from '../src/index.ts'

// Media (ADR-032) for media.playback.v1, always tinted: the tile takes the artwork's colour under the satin finish, and a
// slate while there is no artwork ("Custom widget backgrounds · satin" board). At 4×2 the artwork, NOW PLAYING, title and
// artist, and one Play/Pause pill. 4×4 keeps previous and next beside it; 2×1 is the title and a play/pause target.
const playing = eq(bind('media.state'), 'playing')
const idle = eq(bind('media.state'), 'idle')
const title = fallback(bind('media.title'), 'Nothing playing')
const artist = Text(bind('media.artist'), { lines: 1, when: and(bind('media.artist'), not(idle)) })
const transport = HStack([
  Button('media', 'previous', { icon: { name: 'previous' }, when: and(bind('media.supports.previous'), not(idle)) }),
  Button('media', 'play', { icon: { name: 'play' }, when: and(bind('media.supports.play'), not(playing)) }),
  Button('media', 'pause', { icon: { name: 'pause' }, when: and(bind('media.supports.pause'), playing) }),
  Button('media', 'next', { icon: { name: 'next' }, when: and(bind('media.supports.next'), not(idle)) }),
], { justify: 'between', gap: 0 })
const heading = VStack([Caption(setting('label')), Title(title, { lines: 1 }), artist], { gap: 0 })

export default defineWidget({
  key: 'haku.media', release: '3.0.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: 'Now playing' },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    '2x2': VStack([HStack([Spacer(), Icon('music')], { gap: 0 }), Spacer(), heading, templates.mediaPlayPause('media', { pill: true })], { gap: 1, align: 'stretch' }),
    '4x2': templates.Media({ input: 'media', label: setting('label') })['4x2'],
    '4x4': VStack([
      Image(bind('media.artwork'), { fit: 'fill', when: bind('media.artwork') }),
      heading,
      transport,
    ], { gap: 3, align: 'stretch' }),
    '2x1': HStack([VStack([Title(title, { lines: 1 }), Text(bind('media.artist'), { lines: 1, when: and(bind('media.artist'), not(idle)) })], { gap: 0 }), Spacer(), templates.mediaPlayPause('media')]),
  },
  preview: {
    inputs: {
      media: {
        state: 'playing', title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Kitchen speaker',
        artwork: null, duration: 248, position: 100, positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
        supports: { play: true, pause: true, next: true, previous: true, setVolume: true },
      },
    },
  },
})

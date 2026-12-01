import { and, bind, Button, defineWidget, eq, fallback, HStack, Image, not, setting, templates, Title, VStack, Label, Caption, Spacer } from '../src/index.ts'

// Media (ADR-032, HAK-140) for media.playback.v1, as the Home board draws it: at 4×2 the artwork on the left, title and
// artist, three transport targets in 2u and progress that counts forward between reports. Smaller footprints keep the
// same parts. Always tinted: the tile takes the artwork's colour under the satin finish, and a slate while there is none.
const playing = eq(bind('media.state'), 'playing')
const idle = eq(bind('media.state'), 'idle')
const title = fallback(bind('media.title'), 'Nothing playing')
const transport = HStack([
  Button('media', 'previous', { icon: { name: 'previous' }, when: and(bind('media.supports.previous'), not(idle)) }),
  Button('media', 'play', { icon: { name: 'play' }, when: and(bind('media.supports.play'), not(playing)) }),
  Button('media', 'pause', { icon: { name: 'pause' }, when: and(bind('media.supports.pause'), playing) }),
  Button('media', 'next', { icon: { name: 'next' }, when: and(bind('media.supports.next'), not(idle)) }),
], { justify: 'between', gap: 0 })
const playPause = HStack([
  Button('media', 'play', { icon: { name: 'play' }, when: and(bind('media.supports.play'), not(playing)) }),
  Button('media', 'pause', { icon: { name: 'pause' }, when: and(bind('media.supports.pause'), playing) }),
], { gap: 0 })
const heading = VStack([
  Caption(setting('label')),
  VStack([Title(title, { lines: 1 }), Label(bind('media.artist'), { lines: 1, when: not(idle) })], { gap: 1 }),
], { gap: 1.5 })
const large = templates.Media({ input: 'media', label: setting('label') })['4x2']

export default defineWidget({
  key: 'haku.media', release: '3.0.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: 'Now playing' },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    '2x2': VStack([heading, Spacer(), transport], { gap: 0, align: 'stretch' }),
    '4x2': large,
    '4x4': VStack([
      Image(bind('media.artwork'), { fit: 'fill', when: bind('media.artwork') }),
      heading,
      transport,
    ], { gap: 3, align: 'stretch' }),
    '2x1': HStack([VStack([Title(title, { lines: 1 }), Label(bind('media.artist'), { lines: 1, when: not(idle) })], { gap: 0 }), Spacer(), playPause]),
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

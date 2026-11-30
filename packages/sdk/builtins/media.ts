import { and, bind, Button, Caption, defineWidget, eq, fallback, HStack, Image, Label, not, setting, Text, Title, VStack } from '../src/index.ts'

// A plain Media widget for media.playback.v1 (HAK-133), so a page can hold the player Smart rotate brings forward
// (ADR-026). Visual polish is HAK-119. The track position isn't shown yet: the renderer has no way to count it forward.
const playing = eq(bind('media.state'), 'playing')
const idle = eq(bind('media.state'), 'idle')
const title = fallback(bind('media.title'), 'Nothing playing')
const artist = Text(bind('media.artist'), { lines: 1, when: not(idle) })
/** Previous, play or pause, and next. Small footprints show icons only. */
const controls = (labels: boolean) => HStack([
  Button('media', 'previous', { icon: { name: 'previous' }, ...(labels ? { label: 'Previous' } : {}), when: and(bind('media.supports.previous'), not(idle)) }),
  Button('media', 'play', { icon: { name: 'play' }, ...(labels ? { label: 'Play' } : {}), when: and(bind('media.supports.play'), not(playing)) }),
  Button('media', 'pause', { icon: { name: 'pause' }, ...(labels ? { label: 'Pause' } : {}), when: and(bind('media.supports.pause'), playing) }),
  Button('media', 'next', { icon: { name: 'next' }, ...(labels ? { label: 'Next' } : {}), when: and(bind('media.supports.next'), not(idle)) }),
], { gap: 2 })
const playPause = HStack([
  Button('media', 'play', { icon: { name: 'play' }, label: 'Play', when: and(bind('media.supports.play'), not(playing)) }),
  Button('media', 'pause', { icon: { name: 'pause' }, label: 'Pause', when: and(bind('media.supports.pause'), playing) }),
])
const artwork = Image(bind('media.artwork'), { fit: 'fill', when: bind('media.artwork') })

export default defineWidget({
  key: 'haku.media', release: '1.0.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: 'Media' },
  layouts: {
    '2x2': VStack([Label(setting('label')), Title(title, { lines: 2 }), artist, controls(false)], { justify: 'between' }),
    '4x2': HStack([
      artwork,
      VStack([Label(setting('label')), Title(title, { lines: 2 }), artist, controls(false)], { justify: 'between' }),
    ], { gap: 3, align: 'stretch' }),
    '4x4': VStack([
      HStack([
        artwork,
        VStack([Label(setting('label')), Title(title, { lines: 2 }), artist, Caption(bind('media.album'), { lines: 1, when: not(idle) })]),
      ], { gap: 3, align: 'start' }),
      controls(true),
    ], { justify: 'between' }),
    '2x1': HStack([Title(title, { lines: 1 }), playPause], { justify: 'between' }),
  },
  preview: {
    inputs: {
      media: {
        state: 'playing', title: 'Blue in Green', artist: 'Miles Davis', album: 'Kind of Blue', source: 'Kitchen speaker',
        artwork: null, duration: 337, position: 42, positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
        supports: { play: true, pause: true, next: true, previous: true, setVolume: true },
      },
    },
  },
})

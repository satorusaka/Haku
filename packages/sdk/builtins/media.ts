import { and, bind, Button, Caption, defineWidget, eq, fallback, HStack, Icon, Image, Label, not, Progress, setting, Spacer, templates, Title, VStack } from '../src/index.ts'

// Media (ADR-032, HAK-140) for media.playback.v1. 4×2 as the Home board draws it: the artwork on the left, title and
// artist, three transport targets in 2u and progress that counts forward between reports. 2×2 is a small card with a
// round play button; 4×4 sets the artwork full-bleed behind the controls, with an optional power button. Tinted from the
// artwork while something plays (a slate without artwork); with nothing playing the tile is the system surface.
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
const progress = Progress(fallback(bind('media.position'), 0), bind('media.duration'), { at: bind('media.positionAt'), running: playing, when: bind('media.duration') })
// The power button, when the player can be switched and the Owner hasn't turned it off in the widget's settings.
const power = Button('media', 'setPower', {
  icon: { name: 'power' }, args: { isOn: not(bind('media.isOn')) }, when: and(setting('powerButton'), bind('media.supports.setPower')),
})

export default defineWidget({
  key: 'haku.media', release: '4.0.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: 'Now playing', powerButton: true },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    // A small card: the artwork and a round play or pause button, then the title, artist and progress.
    '2x2': VStack([
      HStack([Image(bind('media.artwork'), { fit: 'fill' }), Spacer(), templates.mediaPlayPause('media', { round: true })], { gap: 2, align: 'start' }),
      Spacer(),
      VStack([Title(title, { lines: 1 }), Label(bind('media.artist'), { lines: 1, when: not(idle) })], { gap: 0 }),
      progress,
    ], { gap: 2, align: 'stretch' }),
    '4x2': large,
    // Full-bleed artwork darkened toward the foot: the player, then the title, artist, controls and progress.
    '4x4': {
      background: { kind: 'image', source: { bind: 'media.artwork' }, when: not(idle) },
      root: VStack([
        HStack([Icon('speaker'), Label(setting('label'), { lines: 1, color: 'primary' })], { gap: 2 }),
        Spacer(),
        VStack([Title(title, { lines: 2 }), Label(bind('media.artist'), { lines: 1, when: not(idle) })], { gap: 1 }),
        // Left-aligned like the player card it follows; the spacer keeps the targets at their 1u size.
        HStack([power, ...(transport.type === 'stack' ? transport.children : []), Spacer(), Spacer()], { gap: 1 }),
        progress,
      ], { gap: 3, align: 'stretch' }),
    },
    '2x1': HStack([VStack([Title(title, { lines: 1 }), Label(bind('media.artist'), { lines: 1, when: not(idle) })], { gap: 0 }), Spacer(), playPause]),
  },
  preview: {
    inputs: {
      media: {
        state: 'playing', title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Kitchen speaker',
        artwork: null, duration: 248, position: 100, positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
        isOn: true, supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true },
      },
    },
  },
})

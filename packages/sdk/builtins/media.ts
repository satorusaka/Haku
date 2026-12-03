import { and, bind, Button, defineWidget, eq, fallback, HStack, Icon, Image, join, Label, not, Progress, setting, Slider, Spacer, templates, text, Title, toggle, VStack } from '../src/index.ts'

const playing = eq(bind('media.state'), 'playing')
const idle = eq(bind('media.state'), 'idle')
const title = fallback(bind('media.title'), 'Nothing playing')
const artist = bind('media.artist')
const status = bind('status')
const player = setting('label')
const singleLine = { lines: 1, overflow: 'marquee' } as const
const artistOrStatus = [
  Label(status, { ...singleLine, when: status }),
  Label(artist, { ...singleLine, when: and(not(status), not(idle), artist) }),
]
const details = VStack([Title(title, singleLine), ...artistOrStatus], { id: 'track-details', gap: 0 })
const artwork = Image(bind('media.artwork'), { fit: 'fill' })
const next = Button('media', 'next', { icon: { name: 'next' }, when: and(bind('media.supports.next'), not(idle)) })
const playPause = templates.mediaPlayPause('media')
const transport = HStack([
  Button('media', 'previous', { icon: { name: 'previous' }, when: and(bind('media.supports.previous'), not(idle)) }),
  playPause,
  next,
], { id: 'transport', gap: 0, justify: 'between' })

const progress = (showTimes = false) => Progress(fallback(bind('media.position'), 0), bind('media.duration'), {
  at: bind('media.positionAt'), running: playing, when: bind('media.duration'), showTimes,
})
const power = Button('media', 'setPower', {
  icon: { name: 'power' }, args: { isOn: not(bind('media.isOn')) }, when: and(setting('powerButton'), bind('media.supports.setPower')),
})
const volume = HStack([
  Icon('volume-low', { color: 'secondary' }),
  Slider('media', 'setVolume', bind('media.volume'), { min: 0, max: 100 }, { presentation: 'track' }),
  Icon('volume-high', { color: 'secondary' }),
], { id: 'volume', gap: 2.5, when: bind('media.supports.setVolume') })

export default defineWidget({
  key: 'haku.media', release: '4.2.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: text('Name', 'Now playing'), powerButton: toggle('Power button', true) },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    '2x1': HStack([details, playPause], { gap: 0 }),
    '2x2': VStack([
      HStack([artwork, Spacer(), playPause], { id: 'thumbnail-row', gap: 0, align: 'start' }),
      Spacer(), details, progress(),
    ], { gap: 1.5, align: 'stretch' }),
    '4x1': HStack([artwork, details, HStack([playPause, next], { id: 'compact-transport', gap: 0 })], { gap: 1.5 }),
    '4x2': templates.Media({ input: 'media', label: player })['4x2'],
    '4x4': {
      background: { kind: 'image', source: { bind: 'media.artwork' }, when: not(idle) },
      root: VStack([
        HStack([Icon('speaker'), Label(player, { ...singleLine, color: 'primary' }), power], { id: 'player-header', gap: 1.5 }),
        Spacer(),
        HStack([details, transport], { gap: 1 }),
        progress(true),
      ], { gap: 2, align: 'stretch' }),
    },
    '6x3': {
      background: { kind: 'system' },
      root: HStack([
        artwork,
        VStack([
          VStack([
            Title(join(' — ', title, artist), singleLine),
            Label(status, { ...singleLine, when: status }),
            Label(player, { ...singleLine, when: not(status) }),
          ], { gap: 0.5 }),
          progress(true),
          transport,
          volume,
        ], { gap: 0, align: 'stretch', justify: 'between' }),
      ], { gap: 4, align: 'stretch' }),
    },
    '4x6': {
      background: { kind: 'system' },
      root: VStack([
        artwork, details, progress(true),
        HStack([HStack([power], { gap: 0 }), transport, Spacer()], { id: 'player-controls', gap: 0 }),
      ], { gap: 2, align: 'stretch' }),
    },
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

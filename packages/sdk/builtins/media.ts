import { and, bind, Button, defineWidget, eq, fallback, HStack, Icon, Image, join, Label, not, setting, Slider, Spacer, templates, text, Title, toggle, VStack } from '../src/index.ts'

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
const details = (options: { grow?: boolean, align?: 'center', gap?: number } = {}) =>
  VStack([Title(title, singleLine), ...artistOrStatus], { id: 'track-details', gap: 0, ...options })
const artwork = Image(bind('media.artwork'), { fit: 'fill' })
const next = Button('media', 'next', { icon: { name: 'next' }, when: and(bind('media.supports.next'), not(idle)) })
const playPause = templates.mediaPlayPause('media')
const transport = HStack([
  Button('media', 'previous', { icon: { name: 'previous' }, when: and(bind('media.supports.previous'), not(idle)) }),
  playPause,
  next,
], { id: 'transport', gap: 0, justify: 'between' })

// Where it shows the times, the bar scrubs to a position if the player reports supports.seek; the elapsed time shows
// where a drag lands. The compact layouts keep a read-only bar: they have no times to show, and no room for a 44 px
// scrub band beside their transport.
const progress = (showTimes = false) => templates.mediaProgress('media', showTimes, { seek: showTimes })
const power = Button('media', 'setPower', {
  icon: { name: 'power' }, args: { isOn: not(bind('media.isOn')) }, when: and(setting('powerButton'), bind('media.supports.setPower')),
})
// A groove with its glyphs at the ends: 16 px, 10 px from the groove, outside the drag area.
const volume = Slider('media', 'setVolume', bind('media.volume'), { min: 0, max: 100 }, {
  id: 'volume', presentation: 'groove', icons: { low: { name: 'volume-low' }, high: { name: 'volume-high' } }, when: bind('media.supports.setVolume'),
})

export default defineWidget({
  key: 'haku.media', release: '4.3.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: text('Name', 'Now playing'), powerButton: toggle('Power button', true) },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    '2x2': VStack([
      // Play or pause sits in the middle of the room between the artwork and the tile's edge: the row's gap matches the
      // tile's inset, so the centred target lands halfway to the edge rather than halfway to the inset.
      HStack([artwork, HStack([playPause], { gap: 0, grow: true, justify: 'center' })], { id: 'thumbnail-row', gap: 3.5, align: 'start' }),
      Spacer(), details(), progress(),
    ], { gap: 1.5, align: 'stretch' }),
    '4x1': {
      padding: 2.5,
      root: HStack([artwork, details({ grow: true }), HStack([playPause, next], { id: 'compact-transport', gap: 0, justify: 'end', inset: 1.5 })], { gap: 3 }),
    },
    '4x2': templates.Media({ input: 'media', label: player })['4x2'],
    '4x4': {
      // 16 px on every side: the end glyphs, the text and the progress all line up 16 px in, and the times sit 16 px up.
      padding: 4,
      background: { kind: 'image', source: { bind: 'media.artwork' }, scrim: 'edges', when: not(idle) },
      root: VStack([
        HStack([Icon('speaker'), Label(player, { ...singleLine, color: 'primary', grow: true }), power], { id: 'player-header', gap: 1.5 }),
        Spacer(),
        HStack([details({ grow: true }), transport], { gap: 1 }),
        // The bar's scrub band and the transport targets sit 44 px apart, centre to centre; the spacer above takes up the slack.
        progress(true),
      ], { gap: 6, align: 'stretch' }),
    },
    '6x3': {
      padding: 5,
      root: HStack([
        artwork,
        VStack([
          VStack([
            VStack([
              Title(join(' — ', title, artist), singleLine),
              Label(status, { ...singleLine, when: status }),
              Label(player, { ...singleLine, when: not(status) }),
            ], { gap: 0.5 }),
            progress(true),
          ], { gap: 6, align: 'stretch' }),
          // The free height splits 2 : 3 around the transport, so its glyphs sit midway between the progress bar and the
          // volume groove, with the times hanging under the bar. The volume ends at the artwork's bottom edge.
          Spacer(), Spacer(),
          // The transport keeps its natural width, centred under the progress.
          HStack([transport], { gap: 0, justify: 'center' }),
          Spacer(), Spacer(), Spacer(),
          volume,
        ], { gap: 0, align: 'stretch', grow: true }),
      ], { gap: 4, align: 'stretch' }),
    },
    '4x6': {
      padding: 5,
      root: VStack([
        VStack([Image(bind('media.artwork'), { fit: 'fill', aspect: 'square' })], { id: 'cover', gap: 0, grow: true }),
        VStack([
          // 14 px between the text and the bar and between the times and the glyphs. The glyphs and the groove sit
          // 44 px apart, centre to centre, so their targets meet without overlapping.
          VStack([details({ align: 'center', gap: 0.5 }), progress(true)], { gap: 3.5, align: 'stretch' }),
          VStack([
            // Power and an empty slot of the same width either side, so the transport sits in the middle.
            HStack([HStack([power], { gap: 0, grow: true }), transport, HStack([Spacer()], { gap: 0, grow: true })], { id: 'player-controls', gap: 0 }),
            volume,
          ], { gap: 6, align: 'stretch' }),
        ], { gap: 3.5, align: 'stretch', inset: 1 }),
      ], { gap: 3.5, align: 'stretch' }),
    },
  },
  preview: {
    inputs: {
      media: {
        state: 'playing', title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Kitchen speaker',
        artwork: null, duration: 248, position: 100, positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
        isOn: true, supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true },
      },
    },
  },
})

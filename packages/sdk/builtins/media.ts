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
const next = templates.mediaSkip('media', 'next')
const playPause = templates.mediaPlayPause('media')
const transport = templates.mediaTransport('media')

// Where it shows the times, the bar scrubs to a position if the player reports supports.seek; the elapsed time shows
// where a drag lands. The compact layouts keep a read-only bar: they have no times to show, and no room for a 44 px
// scrub band beside their transport.
const progress = (showTimes = false) => templates.mediaProgress('media', showTimes, { seek: showTimes })
// Power and more flank the transport in secondary, a step below the glyphs you reach for most. More has no action yet:
// it draws the glyph only, with no target.
const power = Button('media', 'setPower', {
  icon: { name: 'power' }, color: 'secondary', args: { isOn: not(bind('media.isOn')) },
  when: and(setting('powerButton'), bind('media.supports.setPower')),
})
const more = Icon('more-horizontal', { color: 'secondary' })
// Power, the transport and more across the row; equal slots either side keep the transport in the middle.
const controls = (inset = 0) => HStack([
  HStack([power], { gap: 0, grow: true }), transport, HStack([more], { gap: 0, grow: true, justify: 'end' }),
], { id: 'player-controls', gap: 0, ...(inset ? { inset } : {}) })
// The title and artist on one line, the player's name (or the widget's status) under it.
const heading = VStack([
  Title(join(' — ', title, artist), singleLine),
  Label(status, { ...singleLine, when: status }),
  Label(player, { ...singleLine, when: not(status) }),
], { id: 'heading', gap: 0.5 })
// A groove with its glyphs at the ends: 16 px, 10 px from the groove, outside the drag area.
const volume = Slider('media', 'setVolume', bind('media.volume'), { min: 0, max: 100 }, {
  id: 'volume', presentation: 'groove', icons: { low: { name: 'volume-low' }, high: { name: 'volume-high' } }, when: bind('media.supports.setVolume'),
})

export default defineWidget({
  key: 'haku.media', release: '4.4.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: text('Name', 'Now playing'), powerButton: toggle('Power button', true) },
  palette: templates.mediaPalette,
  container: templates.mediaContainer('media'),
  layouts: {
    '2x2': VStack([
      // Play or pause sits in the middle of the room between the artwork and the tile's edge: the row's gap matches the
      // tile's inset, so the centred target lands halfway to the edge rather than halfway to the inset. Down the
      // artwork's height the spare room splits 1 : 3, so the glyph sits as far from the tile's top as from its side.
      HStack([
        artwork,
        VStack([Spacer(), HStack([playPause], { gap: 0, justify: 'center' }), Spacer(), Spacer(), Spacer()], { gap: 0, grow: true, align: 'stretch' }),
      ], { id: 'thumbnail-row', gap: 3.5, align: 'stretch' }),
      Spacer(), details(), progress(),
    ], { gap: 1.5, align: 'stretch' }),
    '4x1': {
      padding: 2.5,
      root: HStack([artwork, details({ grow: true }), HStack([playPause, next], { id: 'compact-transport', gap: 0, justify: 'end', inset: 3 })], { gap: 3 }),
    },
    '4x2': templates.Media({ input: 'media' })['4x2'],
    '4x4': {
      // 16 px on every side; the controls row sits 8 px further in, as in 4×6.
      padding: 4,
      background: { kind: 'image', source: { bind: 'media.artwork' }, scrim: 'edges', when: not(idle) },
      root: VStack([
        heading,
        Spacer(),
        // The controls and the bar's scrub band sit 44 px apart, centre to centre, so their targets meet without overlapping.
        VStack([controls(2), progress(true)], { gap: 7.5, align: 'stretch' }),
      ], { gap: 0, align: 'stretch' }),
    },
    '6x3': {
      padding: 5,
      root: HStack([
        artwork,
        VStack([
          VStack([heading, progress(true)], { gap: 6, align: 'stretch' }),
          // The free height splits 1 : 2 around the controls, so their glyphs sit about midway between the progress bar
          // and the volume groove, with the times hanging under the bar. The volume ends at the artwork's bottom edge.
          Spacer(),
          controls(),
          Spacer(), Spacer(),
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
            controls(),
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

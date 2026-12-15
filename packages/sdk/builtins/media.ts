import { and, bind, Button, Choice, defineWidget, DrawerLevel, DrawerToggle, eq, fallback, HStack, Image, join, Label, More, not, Overlay, Section, setting, Slider, Spacer, templates, text, Title, toggle, VStack } from '../src/index.ts'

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
const details = (options: { grow?: boolean } = {}) =>
  VStack([Title(title, singleLine), ...artistOrStatus], { id: 'track-details', gap: 0, ...options })
const artwork = Image(bind('media.artwork'), { fit: 'fill' })
const next = templates.mediaSkip('media', 'next')
const playPause = templates.mediaPlayPause('media')
const transport = templates.mediaTransport('media')

// Where it shows the times, the bar scrubs to a position if the player reports supports.seek; the elapsed time shows
// where a drag lands. The compact layouts keep a read-only bar: they have no times to show, and no room for a 44 px
// scrub band beside their transport.
const progress = (showTimes = false) => templates.mediaProgress('media', showTimes, { seek: showTimes })
// Power and More flank the transport in secondary, a step below the glyphs you reach for most. More opens the drawer.
const power = Button('media', 'setPower', {
  icon: { name: 'power_settings_new' }, color: 'secondary', args: { isOn: not(bind('media.isOn')) },
  when: and(setting('powerButton'), bind('media.supports.setPower')),
})
const more = More({ id: 'more' })
// Shuffle and repeat sit either side of the transport on the larger sizes, lit in accent while on and in tertiary while
// off: on an artwork tint the accent is white, so the off state has to step down further than secondary to read as off.
// Repeat cycles off, all, one; one shows the glyph with its 1. Each hides when the player doesn't take it.
const shuffle = bind('media.shuffle')
const repeat = bind('media.repeat')
const shuffleButton = HStack([
  Button('media', 'setShuffle', { icon: { name: 'shuffle' }, color: 'tertiary', args: { shuffle: true }, when: not(eq(shuffle, true)) }),
  Button('media', 'setShuffle', { icon: { name: 'shuffle' }, color: 'accent', args: { shuffle: false }, when: eq(shuffle, true) }),
], { id: 'shuffle', gap: 0, when: bind('media.supports.shuffle') })
const repeatButton = HStack([
  Button('media', 'setRepeat', { icon: { name: 'repeat' }, color: 'tertiary', args: { repeat: 'all' }, when: and(not(eq(repeat, 'all')), not(eq(repeat, 'one'))) }),
  Button('media', 'setRepeat', { icon: { name: 'repeat' }, color: 'accent', args: { repeat: 'one' }, when: eq(repeat, 'all') }),
  Button('media', 'setRepeat', { icon: { name: 'repeat_one' }, color: 'accent', args: { repeat: 'off' }, when: eq(repeat, 'one') }),
], { id: 'repeat', gap: 0, when: bind('media.supports.repeat') })
// Shuffle, the transport and repeat across the row, centred. Seven targets don't fit across a 4-column tile, so power
// and More sit in the top corner instead (corner()).
const controls = (inset = 0) => HStack([shuffleButton, transport, repeatButton], {
  id: 'player-controls', gap: 1, justify: 'center', ...(inset ? { inset } : {}),
})
// Power and More, top right beside the heading.
const corner = HStack([power, more], { id: 'corner', gap: 0 })
// "Playing from": the app, else the input (Spotify, HDMI 1). Read-only; the Source row in the drawer switches it. It
// rides after the widget's name on the second line ("Living room · Spotify") while the Owner has it on (off by default)
// and the player reports one.
const from = fallback(bind('media.app'), bind('media.source'))
// The labels of the larger sizes (6×3, 4×4, 4×6): the title and artist on one line; under it the widget's status, else
// its name and where it is playing from.
const labels = (options: { align?: 'center', grow?: boolean, inset?: number } = {}) => VStack([
  Title(join(' — ', title, artist), singleLine),
  Label(status, { ...singleLine, when: status }),
  Label(join(' · ', player, from), { ...singleLine, when: and(not(status), setting('sourceLabel')) }),
  Label(player, { ...singleLine, when: and(not(status), not(setting('sourceLabel'))) }),
], { id: 'heading', gap: 0.5, ...options })
const heading = labels({ grow: true })
// A groove with its glyphs at the ends: 16 px, 10 px from the groove, outside the drag area.
const volume = Slider('media', 'setVolume', bind('media.volume'), { min: 0, max: 100 }, {
  id: 'volume', presentation: 'groove', icons: { low: { name: 'volume_down' }, high: { name: 'volume_up' } }, when: bind('media.supports.setVolume'),
})

// The More drawer (Haku DS Media drawer on "Widget language v2"): power and volume, the input (only when the player lists
// inputs), shuffle and repeat. Switching the
// input happens only here, never on the tile.
const field = (name: string) => bind(`media.${name}`)
const drawer = {
  sections: [
    // A drawer holds at most four sections, so volume shares power's.
    Section(undefined, [
      DrawerToggle('Power', 'media', 'setPower', field('isOn'), { when: field('supports.setPower') }),
      DrawerLevel('Volume', 'media', 'setVolume', field('volume'), { min: 0, max: 100 }, { unit: '%', when: field('supports.setVolume') }),
    ]),
    Section('Source', [Choice('Source', 'media', 'setSource', field('source'), 'media.sources')], { when: field('supports.source') }),
    Section(undefined, [DrawerToggle('Shuffle', 'media', 'setShuffle', field('shuffle'), { icon: 'shuffle' })], { when: field('supports.shuffle') }),
    Section('Repeat', [Choice('Repeat', 'media', 'setRepeat', field('repeat'), 'media.repeatModes', {
      labels: { off: 'Off', all: 'All', one: 'One' },
      icons: { off: 'repeat', all: 'repeat', one: 'repeat_one' },
    })], { when: field('supports.repeat') }),
  ],
}

export default defineWidget({
  key: 'haku.media', release: '4.6.0', title: 'Media',
  inputs: { media: 'media.playback.v1' },
  settings: { label: text('Name', 'Now playing'), powerButton: toggle('Power button', false), sourceLabel: toggle('Playing from', false) },
  drawer,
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
    // No More at 4×1: the row has no room beside the transport; a long press opens the drawer.
    '4x1': {
      padding: 2.5,
      root: HStack([artwork, details({ grow: true }), HStack([playPause, next], { id: 'compact-transport', gap: 0, justify: 'end', inset: 3 })], { gap: 3 }),
    },
    // The catalog's 4×2 (templates.Media) with More beside the title: shuffle, repeat and the input live in the drawer.
    '4x2': HStack([
      artwork,
      VStack([
        HStack([details({ grow: true }), more], { gap: 1, align: 'start' }),
        Spacer(),
        HStack([transport], { gap: 0, justify: 'center' }),
        Spacer(),
        progress(),
      ], { gap: 0, align: 'stretch' }),
    ], { gap: 3.5, align: 'stretch' }),
    '4x4': {
      // 16 px on every side; the controls row sits 8 px further in, as in 4×6.
      padding: 4,
      background: { kind: 'image', source: { bind: 'media.artwork' }, scrim: 'edges', when: not(idle) },
      root: VStack([
        HStack([heading, corner], { gap: 2, align: 'start' }),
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
          VStack([HStack([heading, corner], { gap: 2, align: 'start' }), progress(true)], { gap: 6, align: 'stretch' }),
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
          // Power and More flank the text, from its top. The text is centred on the tile, inset past the glyphs, in a layer
          // under them, so a long title scrolls between them instead of squeezing their targets, and it stays centred when
          // Power is off. 20 px between the text and the bar, so their targets clear the bar's scrub band, and 14 px between
          // the times and the glyphs. The glyphs and the groove sit 44 px apart, centre to centre, so their targets meet
          // without overlapping.
          VStack([Overlay([
            labels({ align: 'center', inset: 8 }),
            HStack([power, Spacer(), more], { id: 'flank', gap: 0, align: 'start' }),
          ]), progress(true)], { gap: 5, align: 'stretch' }),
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
        state: 'playing', title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Line-in',
        sources: ['Line-in', 'TV', 'Spotify Connect'], app: 'Spotify', shuffle: true, repeat: 'off', repeatModes: ['off', 'all', 'one'],
        artwork: null, duration: 248, position: 100, positionAt: '2026-11-30T09:00:00.000Z', volume: 35,
        isOn: true, supports: {
          play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true,
        },
      },
    },
  },
})

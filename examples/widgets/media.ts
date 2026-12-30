import {
  alternatives, artwork, button, choiceRow, optional, clip, drawer, frame, icon, image, input, joined, levelRow, marquee, modify, more, opensCover, padding,
  progress, range, section, setting, stack, text, textSetting, toggle, toggleRow, toggleSetting, widget, preview,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { moment, nowPlaying } from './samples.ts'
import { failed, noFailure } from './switches.ts'

// Media (ADR-033, HAK-312): v2's player at all six sizes. The tile takes its colour from the album artwork (a slate
// until there is one, the plain surface with nothing playing); 4×4 draws the artwork itself under an edge scrim.
type Field = Extract<WidgetPredicate, { field: unknown }>
type Equals = Extract<WidgetPredicate, { equals: unknown }>
const player = input('player', 'media.playback.v1')
type MediaField = Parameters<typeof player.field>[0]
type MediaAction = Parameters<typeof player.action>[0]
const field = (name: MediaField) => player.field(name)
const settings = {
  label: textSetting('Name', 'Now playing'),
  powerButton: toggleSetting('Power button', false),
  volumeSlider: toggleSetting('Volume slider', true),
  sourceLabel: toggleSetting('Playing from', false),
}
const name = setting(settings, 'label')
const is = (name: MediaField, value: string | boolean): Equals => ({ field: field(name), equals: value })
const isnt = (name: MediaField, value: string | boolean): Equals => ({ field: field(name), equals: value, not: true })
const supports = (name: MediaAction | 'shuffle' | 'repeat' | 'source'): Equals => is(`supports.${name}` as MediaField, true)
const idle = is('state', 'idle')
const playing = is('state', 'playing')
const title = field('title')

/** One line that slides while it is too long, as v2's media text. */
const line = (expr: Parameters<typeof text>[0], size: 13 | 14 | 16, when?: WidgetPredicate[]): WidgetNode => {
  const node = marquee(text(expr, size === 13 ? 'label' : 'title', { size, weight: size === 13 ? 'regular' : 'medium', leading: 'normal', lines: 1 }))
  return { ...(size === 13 ? { ...node, level: 'secondary' as const } : node), ...(when ? { when } : {}) }
}
/** Under "Nothing playing": the player's name (the widget's Name, which follows the bound player, e.g. "HomePod mini"). */
const idleSubtitle = (): WidgetNode[] => [line(name, 13, [{ field: title, present: false }])]

/** The title, else "Nothing playing", over the artist while something is loaded. */
const details = (size: 14 | 16): WidgetNode => stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 0, fill: true },
  line(title, size, [{ field: title, present: true }]),
  line('Nothing playing', size, [{ field: title, present: false }]),
  // A failed command takes the artist's line while there is one, as v2's.
  line(failed, 13, [{ field: failed, present: true }]),
  line(field('artist'), 13, [noFailure, isnt('state', 'idle'), { field: field('artist'), present: true }]),
  ...idleSubtitle().map(item => ({ ...item, when: [noFailure, ...((item as { when?: WidgetPredicate[] }).when ?? [])] })),
)
const fromOn: Field = { field: setting(settings, 'sourceLabel'), equals: true }
const powerOn: Field = { field: setting(settings, 'powerButton'), equals: true }
/** The larger sizes' heading: "Title — Artist", under it the name, and where it plays from while the Owner shows it. */
const heading = (): WidgetNode => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 2, fill: true },
  line(joined(' — ', title, field('artist')), 16, [{ field: title, present: true }]),
  line('Nothing playing', 16, [{ field: title, present: false }]),
  line(failed, 13, [{ field: failed, present: true }]),
  line(joined(' · ', name, field('app')), 13, [noFailure, fromOn, { field: field('app'), present: true }]),
  line(joined(' · ', name, field('source')), 13, [noFailure, fromOn, { field: field('app'), present: false }]),
  line(name, 13, [noFailure, { ...fromOn, not: true }, { field: title, present: true }]),
  ...idleSubtitle().map(item => ({ ...item, when: [noFailure, { ...fromOn, not: true }, ...((item as { when?: WidgetPredicate[] }).when ?? [])] })),
)

/** 4×6's heading, as a music app's Now Playing: the title over the artist, start-aligned; the name while nothing is loaded. */
const songHeading: WidgetNode = stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 2, fill: true },
  line(title, 16, [{ field: title, present: true }]),
  line('Nothing playing', 16, [{ field: title, present: false }]),
  line(field('artist'), 13, [isnt('state', 'idle'), { field: field('artist'), present: true }]),
  line(name, 13, [{ field: title, present: true }, { any: [idle, { field: field('artist'), present: false }] }]),
  ...idleSubtitle(),
)

/** 3×3 and 3×6's heading: the title bold over the artist, start-aligned; "Nothing playing" while there is no title. */
const titleBlock: WidgetNode[] = [
  { ...stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 2, fill: true },
    marquee(text(title, 'title', { size: 16, weight: 'semibold', leading: 'normal', lines: 1 })),
    line(field('artist'), 13, [isnt('state', 'idle'), { field: field('artist'), present: true }]),
  ), when: [{ field: title, present: true }] },
  { ...stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 2, fill: true },
    marquee(text('Nothing playing', 'title', { size: 16, weight: 'semibold', leading: 'normal', lines: 1 })),
    ...idleSubtitle(),
  ), when: [{ field: title, present: false }] },
]
const titleRow = () => stack({ axis: 'horizontal', align: 'start', gap: 8 }, ...titleBlock, more({ outset: true }))
// The narrow sizes keep only the transport, spread wide; shuffle, repeat and power wait in the drawer.
const wideTransport = () => stack({ axis: 'horizontal', align: 'center', justify: 'center', gap: 40 }, ...skip('previous'), ...playPause, ...skip('next'))

const glyph = (name: Parameters<typeof icon>[0], when?: WidgetPredicate[], emphasis?: 'accent' | 'subdued') =>
  (action: MediaAction, label: string, args?: Record<string, string | boolean>): WidgetNode => ({
    ...button(undefined, player.action(action), { label, plain: true, outset: true, ...(emphasis ? { emphasis } : {}), ...(args ? { args } : {}), style: () => icon(name, undefined, 24, true) }),
    ...(when ? { when } : {}),
  })
const skip = (action: 'previous' | 'next') => [
  glyph(action === 'next' ? 'skip_next' : 'skip_previous', [supports(action), isnt('state', 'idle')])(action, action === 'next' ? 'Next' : 'Previous'),
  // A supported skip keeps its place while idle, dimmed.
  glyph(action === 'next' ? 'skip_next' : 'skip_previous', [supports(action), idle], 'subdued')(action, action === 'next' ? 'Next' : 'Previous'),
]
const playPause = [
  glyph('pause', [playing])('pause', 'Pause'),
  glyph('play_arrow', [isnt('state', 'playing')])('play', 'Play'),
]
const transport = stack({ axis: 'horizontal', align: 'center', justify: 'center', gap: 23 }, ...skip('previous'), ...playPause, ...skip('next'))
// Shuffle and repeat flank the transport on the larger sizes: accent while on, quieter than secondary while off.
const shuffle = [
  glyph('shuffle', [supports('shuffle'), isnt('shuffle', true)], 'subdued')('setShuffle', 'Shuffle', { shuffle: true }),
  glyph('shuffle', [supports('shuffle'), is('shuffle', true)], 'accent')('setShuffle', 'Shuffle', { shuffle: false }),
]
const repeat = [
  glyph('repeat', [supports('repeat'), isnt('repeat', 'all'), isnt('repeat', 'one')], 'subdued')('setRepeat', 'Repeat', { repeat: 'all' }),
  glyph('repeat', [supports('repeat'), is('repeat', 'all')], 'accent')('setRepeat', 'Repeat', { repeat: 'one' }),
  glyph('repeat_one', [supports('repeat'), is('repeat', 'one')], 'accent')('setRepeat', 'Repeat', { repeat: 'off' }),
]
// Where five targets can't sit 44 px apart (small zooms), shuffle and repeat give way to the drawer, which has them too.
const flank = (buttons: WidgetNode[]) => optional(stack({ axis: 'horizontal', align: 'center', gap: 0 }, ...buttons))
const controls = () => stack({ axis: 'horizontal', align: 'center', justify: 'center', gap: 25 }, flank(shuffle), transport, flank(repeat))
// Power, a step below the transport, while the Owner shows it and the player can switch.
const power: WidgetNode = {
  ...toggle(field('isOn'), player.action('setPower'), { arg: 'isOn', label: 'Power', plain: true, outset: true, emphasis: 'muted', style: () => icon('power_settings_new', undefined, 24) }),
  when: [powerOn, supports('setPower')],
}
const corner = stack({ axis: 'horizontal', align: 'center', gap: 20 }, power, more({ outset: true }))

/** The position bar; with times it scrubs where the player seeks. */
export const position = (times = false) => progress(field('position'), field('duration'), {
  at: field('positionAt'), running: playing,
  ...(times ? { times: true, seek: { action: player.action('seek'), arg: 'position', when: [supports('seek')] } } : {}),
})
const volumeOn: Field = { field: setting(settings, 'volumeSlider'), equals: true }
/** The volume groove, while the Owner shows it; the drawer keeps volume either way. */
const volume: WidgetNode = {
  ...range(field('volume'), player.action('setVolume'), { arg: 'volume', label: 'Volume', min: 0, max: 100, step: 1, track: 'groove', ends: { low: 'volume_down', high: 'volume_up' } }),
  when: [volumeOn, supports('setVolume')],
}

/** The transport centred in whatever height the heading and the volume leave, so it stays centred when the volume is hidden. */
const centred = (node: WidgetNode): WidgetNode => stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 0, fill: true }, node)

/** The artwork, square, clipped concentric with the tile; a note on a well while there is none. */
const cover = (side: number, note: number): WidgetNode => modify(image(field('artwork'), icon('music_note', undefined, note, true), 'Cover artwork'),
  frame({ width: side, height: side }), clip('concentric'), opensCover('media.playing', player))
/** The artwork as tall as its row, reaching 2 units past it, as v2's. */
const tallCover = (note: number): WidgetNode => modify(image(field('artwork'), icon('music_note', undefined, note, true), 'Cover artwork', 1),
  clip('concentric'), opensCover('media.playing', player))
const tinted = (root: WidgetNode, extra: Record<string, unknown> = {}) => artwork({ root, ...extra }, { image: field('artwork'), when: [isnt('state', 'idle')] })

// The More drawer (Haku DS Media drawer): power and volume, the input (only when the player lists inputs), shuffle and repeat.
export const settingsDrawer = drawer([
  section(undefined,
    { ...toggleRow('Power', field('isOn'), player.action('setPower'), { arg: 'isOn' }), when: [supports('setPower')] },
    { ...levelRow('Volume', field('volume'), player.action('setVolume'), { arg: 'volume', min: 0, max: 100, unit: '%' }), when: [supports('setVolume')] },
  ),
  { ...section('Source', choiceRow('Source', field('source'), player.action('setSource'), { arg: 'source', options: field('sources') })), when: [supports('source')] },
  { ...section(undefined, toggleRow('Shuffle', field('shuffle'), player.action('setShuffle'), { arg: 'shuffle', icon: 'shuffle' })), when: [supports('shuffle')] },
  { ...section('Repeat', choiceRow('Repeat', field('repeat'), player.action('setRepeat'), { arg: 'repeat', options: field('repeatModes'),
    labels: { off: 'Off', all: 'All', one: 'One' }, icons: { off: 'repeat', all: 'repeat', one: 'repeat_one' } })), when: [supports('repeat')] },
], name)

const base = widget('haku.media', '1.0.0', 'Media', [player], {
  // Play or pause sits halfway between the artwork and the tile's edge, level with the artwork's top.
  '2x2': tinted(stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', gap: 10 }, cover(68, 24),
      modify(stack({ axis: 'horizontal', align: 'start', justify: 'center', gap: 0, fill: true }, ...playPause), padding(10))),
    stack({ axis: 'vertical', align: 'stretch', gap: 6 }, details(16), position()),
  )),
  // No More at 4×1: a long press opens the drawer.
  '4x1, 5x1, 6x1': tinted(stack({ axis: 'horizontal', align: 'center', gap: 12, fill: true }, tallCover(24), details(14),
    modify(stack({ axis: 'horizontal', align: 'center', gap: 23 }, ...playPause, ...skip('next')), padding(12))), { padding: 10 }),
  // At small zooms the cover gives up width so the transport's three targets stay 44 px apart.
  '4x2, 6x2': tinted(alternatives(...[tallCover(42), cover(88, 42)].map(art => stack({ axis: 'horizontal', align: 'stretch', gap: 14, fill: true }, art,
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 0, fill: true },
      stack({ axis: 'horizontal', align: 'start', gap: 4 }, details(16), more({ outset: true })),
      transport,
      position(),
    ))))),
  // Built as 4×4: the artwork under an edge scrim, the heading on top, the transport over the bar at the bottom.
  '3x3': artwork({ padding: 16, root: stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 0, fill: true },
    titleRow(),
    stack({ axis: 'vertical', align: 'stretch', gap: 22 }, wideTransport(), position(true)),
  ) }, { image: field('artwork'), when: [isnt('state', 'idle')], fill: 'image' }),
  // The square cover, the heading and bar under it, then the transport centred in the spare height over the volume.
  '3x5, 3x6': tinted(stack({ axis: 'vertical', align: 'stretch', gap: 20, fill: true },
    modify(image(field('artwork'), icon('music_note', undefined, 42, true), 'Cover artwork', 1), clip('concentric'), opensCover('media.playing', player)),
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 0, fill: true },
      stack({ axis: 'vertical', align: 'stretch', gap: 18 }, titleRow(), position(true)),
      // As 4×6: the transport keeps at least 72 units of height, so the cover gives way before it crowds the volume
      // (HAK-469: at 75% on a Pi the volume's tap area covered prev, pause and next).
      centred(modify(stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 0 }, wideTransport()), frame({ height: 72 }))),
      volume,
    ),
  ), { padding: 16 }),
  '4x4, 5x5': artwork({ padding: 16, root: stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 0, fill: true },
    stack({ axis: 'horizontal', align: 'start', gap: 8 }, heading(), corner),
    stack({ axis: 'vertical', align: 'stretch', gap: 30 }, controls(), position(true)),
  ) }, { image: field('artwork'), when: [isnt('state', 'idle')], fill: 'image' }),
  '6x3, 7x3, 8x3': tinted(stack({ axis: 'horizontal', align: 'stretch', gap: 16, fill: true }, tallCover(42),
    // The transport sits centred in the height between the bar and the volume, at any of these sizes.
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
      stack({ axis: 'vertical', align: 'stretch', gap: 24 }, stack({ axis: 'horizontal', align: 'start', gap: 8 }, heading(), corner), position(true)),
      centred(controls()),
      volume,
    )), { padding: 20 }),
  // 7×4 and 8×4 have the width for a full-height cover, as 6×3.
  '7x4, 8x4': tinted(stack({ axis: 'horizontal', align: 'stretch', gap: 16, fill: true }, tallCover(42),
    // The transport sits centred in the height between the bar and the volume, at any of these sizes.
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
      stack({ axis: 'vertical', align: 'stretch', gap: 24 }, stack({ axis: 'horizontal', align: 'start', gap: 8 }, heading(), corner), position(true)),
      centred(controls()),
      volume,
    )), { padding: 20 }),
  // 6×4: a full-height cover would leave the controls too narrow, so the cover takes what they leave, centred.
  '6x4': tinted(stack({ axis: 'horizontal', align: 'stretch', gap: 20, fill: true },
    modify(stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 0, fill: true }, tallCover(42)), frame({ width: 184 })),
    // The transport sits centred in the height between the bar and the volume, at any of these sizes.
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
      stack({ axis: 'vertical', align: 'stretch', gap: 24 }, stack({ axis: 'horizontal', align: 'start', gap: 8 }, heading(), corner), position(true)),
      centred(controls()),
      volume,
    )), { padding: 20 }),
  '4x6, 4x7, 5x7, 5x8': tinted(stack({ axis: 'vertical', align: 'stretch', gap: 14, fill: true },
    modify(image(field('artwork'), icon('music_note', undefined, 42, true), 'Cover artwork', 1), clip('concentric'), opensCover('media.playing', player)),
    // v2 sets the controls 4 in from the artwork's edges. The transport sits centred between the bar and the volume.
    stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true },
      modify(stack({ axis: 'vertical', align: 'stretch', gap: 20 },
        stack({ axis: 'horizontal', align: 'start', gap: 8 }, songHeading, corner),
        position(true)), padding({ horizontal: 4, vertical: 0 })),
      // Each wrapped in a stretching stack: padding alone would shrink the volume slider to its handle. The transport keeps
      // at least 72 units of height (Jimmy's pick), so the cover gives way before it crowds the volume.
      centred(modify(stack({ axis: 'vertical', align: 'stretch', gap: 0 }, modify(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 0 }, controls()), frame({ height: 72 }))), padding({ horizontal: 4, vertical: 0 }))),
      modify(stack({ axis: 'vertical', align: 'stretch', gap: 0 }, volume), padding({ horizontal: 4, vertical: 0 })),
    ),
  ), { padding: 20 }),
}, settings, undefined, settingsDrawer)

// Made-up sample data for the catalog and the loading skeleton (doc 30). As v2's preview, the player reports its source,
// app and volume and supports every command, so the 6×3 and 4×6 previews show the volume groove and power (HAK-354).
export default preview(base, { ...moment, reports: { player: {
  ...nowPlaying, album: 'Coastlines', source: 'Line-in', sources: ['Line-in', 'TV', 'Spotify Connect'], app: 'Spotify', volume: 35,
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true },
} } })

import {
  alternatives, imageColors, shader, button, clip, countdown, event, icon, image, input, joined, level, marquee, modify, more, presents, setting, stack, text,
  textSetting, when, widget, preview,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate } from 'haku-sdk/widgets'
import { nowPlaying, moment } from './samples.ts'
import { position, settingsDrawer } from './media.ts'

// Now playing (Milestone 6, doc 29): one Full Page package that is a page widget and the cover for media.playing.
// As a cover the host fills `player` with the event's resource and adds "Back to Home in 0:42" once playback stops;
// the system handle bar at the bottom closes it. The layout and controls are the same in both places. Doc 35: its
// background is a mesh gradient from the artwork's colours (the key colour's without artwork).
//
// The car dashboard layout (17 Dec): the artwork and a large title on top, Media's bar with its times across, then one
// even row of five controls along the bottom, as a car player's. More sits in the page's top-right corner (on the line
// under the artwork in portrait) so the row stays centred. While the display rests the controls go and the artwork and
// words grow into the room, the artwork at most half the page wide.
const player = input('player', 'media.playback.v1')
type MediaField = Parameters<typeof player.field>[0]
type MediaAction = Parameters<typeof player.action>[0]
const field = (name: MediaField) => player.field(name)
const is = (name: MediaField, value: string | boolean): WidgetPredicate => ({ field: field(name), equals: value })
const isnt = (name: MediaField, value: string | boolean): WidgetPredicate => ({ field: field(name), equals: value, not: true })
const supports = (name: MediaAction | 'shuffle' | 'repeat'): WidgetPredicate => is(`supports.${name}` as MediaField, true)
const playing = is('state', 'playing')
const titled = { field: field('title'), present: true } as const

const settings = { label: textSetting('Name', 'Now playing') }

/** One plain glyph button of the row; shuffle and repeat are accent while on and quieter while off, as Media's. */
const glyph = (name: Parameters<typeof icon>[0], size: number, when: WidgetPredicate[], emphasis?: 'accent' | 'subdued') =>
  (action: MediaAction, label: string, args?: Record<string, string | boolean>): WidgetNode => ({
    ...button(undefined, player.action(action), { label, plain: true, ...(emphasis ? { emphasis } : {}), ...(args ? { args } : {}), style: () => icon(name, undefined, size, true) }),
    when,
  })
/** One even row of five along the bottom: shuffle, previous, play or pause, next and repeat; the transport in the middle. */
const row = (size: number) => {
  const side = Math.round(size * 0.8)
  return stack({ axis: 'horizontal', justify: 'between', align: 'center' },
    stack({ axis: 'horizontal', align: 'center' },
      glyph('shuffle', side, [supports('shuffle'), isnt('shuffle', true)], 'subdued')('setShuffle', 'Shuffle', { shuffle: true }),
      glyph('shuffle', side, [supports('shuffle'), is('shuffle', true)], 'accent')('setShuffle', 'Shuffle', { shuffle: false })),
    glyph('skip_previous', size, [supports('previous')])('previous', 'Previous'),
    stack({ axis: 'horizontal', align: 'center' },
      glyph('pause', size, [playing])('pause', 'Pause'),
      glyph('play_arrow', size, [isnt('state', 'playing')])('play', 'Play')),
    glyph('skip_next', size, [supports('next')])('next', 'Next'),
    stack({ axis: 'horizontal', align: 'center' },
      glyph('repeat', side, [supports('repeat'), isnt('repeat', 'all'), isnt('repeat', 'one')], 'subdued')('setRepeat', 'Repeat', { repeat: 'all' }),
      glyph('repeat', side, [supports('repeat'), is('repeat', 'all')], 'accent')('setRepeat', 'Repeat', { repeat: 'one' }),
      glyph('repeat_one', side, [supports('repeat'), is('repeat', 'one')], 'accent')('setRepeat', 'Repeat', { repeat: 'off' })),
  )
}

// The artwork is the largest square its space holds, so a short page shrinks it rather than pushing the row off (HAK-345).
const cover = (radius: number) => modify(image(field('artwork'), icon('music_note', undefined, 96, true), 'Cover artwork', 1), clip(radius))
/** Centred in a column of its own: in a row that is the largest square of its share, so a wide page never stretches it. */
const square = (radius: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, cover(radius))

/** Where it plays: the display's name for the player and the app, "Living room · Spotify". */
const source = (title: number) => level(text(joined(' · ', setting(settings, 'label'), field('app')), 'caption',
  { size: Math.round(title * 0.34), weight: 'medium', lines: 1 }), 'secondary')
/**
 * The source line, the title bold, and the artist sliding on one line. The title is 80% of the scale the source and
 * artist take theirs from (19 Dec), so a long one shows more. Landscape lets it run to three lines where the column
 * has the height, else two.
 */
const words = (title: number, top: WidgetNode = source(title), align: 'stretch' | 'center' = 'stretch', most: 2 | 3 = 2) => {
  const heading = (value: Parameters<typeof text>[0], lines: number) =>
    text(value, 'title', { size: Math.round(title * 0.8), weight: 'bold', lines, leading: 'tight' })
  const name = most === 3 ? alternatives(heading(field('title'), 3), heading(field('title'), 2)) : heading(field('title'), 2)
  return stack({ axis: 'vertical', gap: 6, align, justify: 'center', fill: true },
    top,
    when(name, titled),
    when(heading('Nothing playing', 2), { ...titled, present: false }),
    when(level(marquee(text(field('artist'), 'title', { size: Math.round(title * 0.5), weight: 'regular', lines: 1 })), 'secondary'),
      { field: field('artist'), present: true }))
}

const background = shader('meshGradient', { colors: imageColors(field('artwork')), speed: 0.15 })

const coverLine = level(text(event.source, 'caption', { family: 'mono', size: 13, transform: 'uppercase', tracking: 'wide' }), 'tertiary')
// Only on a cover: a page has no event, so the line takes no room.
const heading = when(stack({ axis: 'horizontal', justify: 'between', align: 'center' }, coverLine, countdown({ size: 13 })), { field: event.source, present: true })

type Inset = { vertical: number; start: number; end: number }
const page = (inset: Inset, root: WidgetNode, ambient: WidgetNode) => ({ padding: inset, background, root, ambient })

/** Landscape: the artwork as tall as the top row, the words beside it and More in the corner; the bar; the row. */
const landscape = (title: number, control: number, gap: number, inset: Inset) => page(inset,
  stack({ axis: 'vertical', gap: Math.round(gap * 0.75), align: 'stretch', fill: true },
    heading,
    stack({ axis: 'horizontal', gap, align: 'stretch', fill: true },
      cover(Math.round(title / 5)), words(title, undefined, undefined, 3), stack({ axis: 'vertical', justify: 'start' }, more({ outset: true }))),
    position(true),
    row(control)),
  // Resting: the artwork the largest square of its half beside larger words, with the bar kept under them.
  stack({ axis: 'vertical', gap: Math.round(gap * 0.75), align: 'stretch', fill: true },
    stack({ axis: 'horizontal', gap, align: 'center', fill: true }, square(Math.round(title / 5)), words(Math.round(title * 1.15), undefined, undefined, 3)),
    position()))

/** Portrait: the artwork across the top, the words centred in the height under it with More on the source line, the bar, the row. */
const portrait = (title: number, control: number, gap: number, inset: Inset) => page(inset,
  stack({ axis: 'vertical', gap, align: 'stretch', fill: true },
    heading,
    cover(Math.round(title / 4)),
    words(title, stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8 }, source(title), more({ outset: true }))),
    position(true),
    row(control)),
  stack({ axis: 'vertical', gap, align: 'stretch', fill: true },
    cover(Math.round(title / 4)), words(Math.round(title * 1.1)), position()))

// Doc 32: the artwork and type step with the size class; type never shrinks below what reads across a room.
const base = widget('demo.now-playing', '1.0.0', 'Now playing', [player], {
  'page/compact/landscape': landscape(44, 40, 28, { vertical: 24, start: 32, end: 32 }),
  'page/compact/portrait': portrait(40, 40, 20, { vertical: 28, start: 28, end: 28 }),
  'page/regular/landscape': landscape(64, 52, 40, { vertical: 40, start: 48, end: 48 }),
  'page/regular/portrait': portrait(56, 56, 32, { vertical: 48, start: 44, end: 44 }),
  'page/expanded/landscape': landscape(88, 72, 56, { vertical: 64, start: 72, end: 72 }),
  'page/expanded/portrait': portrait(80, 72, 44, { vertical: 72, start: 64, end: 64 }),
}, settings, { accent: { light: '#3f4b58', dark: '#3f4b58', tinted: 'key' } }, settingsDrawer, undefined, [presents('media.playing', player)])

// As Media's preview, the player reports its app, volume and every command, so the preview shows the whole row.
export default preview(base, { ...moment, reports: { player: {
  ...nowPlaying, app: 'Spotify', volume: 35, source: 'Line-in', sources: ['Line-in', 'TV'],
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true },
} } })

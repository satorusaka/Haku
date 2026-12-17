import {
  alternatives, artworkColors, shader, button, clip, countdown, event, icon, image, input, level, marquee, modify, more, presents, stack, text, textSetting, when, widget,
  preview,
} from '@haku/sdk/v3'
import type { V3Node } from '@haku/sdk/v3'
import { nowPlaying, moment } from './samples.ts'
import { position, settingsDrawer, volume } from './media.ts'

// Now playing (Milestone 6, doc 29): one Full Page package that is a page widget and the cover for media.playing.
// As a cover the host fills `player` with the event's resource and adds "Back to Home in 0:42" once playback stops;
// the system handle bar at the bottom closes it. The layout and controls are the same in both places. Doc 35: it draws
// its own background, a mesh gradient from the artwork's colours (the key colour's without artwork). Layout A with D
// while resting (17 Dec): see below.
const player = input('player', 'media.playback.v1')
const state = player.field('state')
const playing = { field: state, equals: 'playing' } as const
const titled = { field: player.field('title'), present: true } as const

const transportGlyphs = {previous:'skip_previous', play:'play_arrow', pause:'pause', next:'skip_next'} as const
const transport = (action: 'previous' | 'play' | 'pause' | 'next', label: string, size: number) =>
  button(undefined, player.action(action), { label, plain: true, emphasis: 'muted', style: () => icon(transportGlyphs[action], undefined, size, true) })
// Beside the artwork the controls spread across the column with a small gap, so a narrow column still holds them (HAK-345).
const controls = (size: number, spread = false) => stack({ axis: 'horizontal', align: 'center', justify: spread ? 'between' : 'center', gap: size * (spread ? 0.3 : 0.9) },
  transport('previous', 'Previous', size * 0.7),
  when(transport('pause', 'Pause', size), playing),
  when(transport('play', 'Play', size), { ...playing, not: true }),
  transport('next', 'Next', size * 0.7),
)

// HAK-345: the artwork is the largest square its space holds, so a short page (an 800×480 display at 200%) shrinks it
// rather than pushing the controls off the page.
const cover = (size: number) => modify(image(player.field('artwork'), icon('music_note', undefined, 96, true), 'Cover artwork', 1), clip(size / 16))
// In a row the artwork is as tall as the row (the controls' column beside it), so it sits at the left as Apple Music's.
const rowArtwork = (size: number) => cover(size)
const centredArtwork = (size: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, cover(size))

/** The title bold over the artist at the same size, one sliding line each, as Apple Music's Now Playing. */
const words = (size: number, align: 'start' | 'center' = 'start') => stack({ axis: 'vertical', gap: 2, align: align === 'center' ? 'center' : 'stretch', fill: align !== 'center' },
  when(marquee(text(player.field('title'), 'title', { size, weight: 'bold', lines: 1 })), titled),
  when(text('Nothing playing', 'title', { size, weight: 'bold', lines: 1 }), { ...titled, present: false }),
  when(level(marquee(text(player.field('artist'), 'title', { size, weight: 'regular', lines: 1 })), 'secondary'),
    { field: player.field('artist'), present: true }),
)
// The title row carries More (Media's drawer: power, volume, source, shuffle and repeat).
const titleRow = (size: number) => stack({ axis: 'horizontal', align: 'center', gap: 12 }, words(size), more({ outset: true }))

const backdrop = shader('meshGradient', { colors: artworkColors(player.field('artwork')), speed: 0.6 })

const coverLine = level(text(event.source, 'caption', { family: 'mono', size: 13, transform: 'uppercase', tracking: 'wide' }), 'tertiary')
// Only on a cover: a page has no event, so the line takes no room and the artwork sits centred.
const heading = when(stack({ axis: 'horizontal', justify: 'between', align: 'center' }, coverLine, countdown({ size: 13 })), { field: event.source, present: true })

// Doc 35, layout A: the artwork large at the left; beside it the title and artist, the bar with its times, the transport
// and Media's volume groove, spread over the artwork's height. While the display rests (layout D) only the artwork and
// the words stay, centred.
const ambient = (title: number) => stack({ axis: 'vertical', gap: 20, align: 'stretch', fill: true },
  centredArtwork(title * 8), words(title, 'center'))
const page = (root: V3Node, title: number, inset: 'loose' | { vertical: number; start: number; end: number } = 'loose') =>
  ({ padding: inset, background: 'own' as const, backdrop, root, ambient: ambient(title) })
// `inset` gives the artwork room around it as Apple Music's. Where the column beside it has room, the artwork is as
// tall as the row and the column spreads over its height: the words and bar at the top, the volume at the bottom and the
// transport centred in the height between. Where it hasn't (a narrow or zoomed page), the artwork is the largest square
// of its half and the column sits centred beside it, `spacing` apart, with the transport a size smaller.
type Inset = { vertical: number; start: number; end: number }
const column = (title: number, control: number, spacing?: number) => stack({ axis: 'vertical', gap: spacing ?? 0, align: 'stretch', justify: spacing ? 'center' : 'between', fill: true },
  stack({ axis: 'vertical', gap: title * 0.6, align: 'stretch' }, titleRow(title), position(true)),
  controls(control, true),
  volume,
)
const landscape = (title: number, control: number, gap: number, inset: Inset, spacing: number, rowSpacing: number) => page(alternatives(
  stack({ axis: 'vertical', gap: 16, align: 'stretch', justify: 'center', fill: true }, heading,
    stack({ axis: 'horizontal', gap, align: 'stretch' }, rowArtwork(title * 8), column(title, control, rowSpacing))),
  stack({ axis: 'vertical', gap: 16, align: 'stretch', fill: true }, heading,
    stack({ axis: 'horizontal', gap, align: 'center', fill: true }, centredArtwork(title * 8), column(title, control * 0.8, spacing))),
), title, inset)
const portrait = (title: number, control: number, inset: Inset) => page(stack({ axis: 'vertical', gap: 24, align: 'stretch', fill: true },
  heading,
  centredArtwork(title * 8),
  stack({ axis: 'vertical', gap: 20, align: 'stretch' }, titleRow(title), position(true), controls(control), volume),
), title, inset)

// Doc 32: the artwork and type step with the size class; type never shrinks below what reads across a room.
const base = widget('demo.now-playing', '1.0.0', 'Now playing', [player], {
  'page/compact/landscape': landscape(22, 68, 28, { vertical: 24, start: 32, end: 32 }, 12, 64),
  'page/compact/portrait': portrait(22, 52, { vertical: 28, start: 24, end: 24 }),
  'page/regular/landscape': landscape(30, 88, 48, { vertical: 48, start: 64, end: 64 }, 32, 150),
  'page/regular/portrait': portrait(30, 68, { vertical: 56, start: 48, end: 48 }),
  'page/expanded/landscape': landscape(44, 96, 72, { vertical: 80, start: 96, end: 96 }, 48, 230),
  'page/expanded/portrait': portrait(40, 84, { vertical: 96, start: 80, end: 80 }),
}, { label: textSetting('Name', 'Now playing') }, { accent: { light: '#3f4b58', dark: '#3f4b58', tinted: 'key' } }, settingsDrawer, undefined, [presents('media.playing', player)])

// As Media's preview, the player reports its volume and supports every command, so the preview shows the groove.
export default preview(base, { ...moment, reports: { player: {
  ...nowPlaying, volume: 35, source: 'Line-in', sources: ['Line-in', 'TV'],
  supports: { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true },
} } })

import {
  button, clip, countdown, event, frame, icon, image, input, level, modify, presents, progress, stack, text, textSetting, when, widget,
  preview,
} from '@haku/sdk/v3'
import { nowPlaying, moment } from './samples.ts'

// Now playing (Milestone 6, doc 29): one Full Page package that is a page widget and the cover for media.playing.
// As a cover the host fills `player` with the event's resource and adds "Back to Home in 0:42" once playback stops;
// the system handle bar at the bottom closes it. The layout and controls are the same in both places.
const player = input('player', 'media.playback.v1')
const state = player.field('state')
const playing = { field: state, equals: 'playing' } as const
const titled = { field: player.field('title'), present: true } as const

const transportGlyphs = {previous:'skip_previous', play:'play_arrow', pause:'pause', next:'skip_next'} as const
const transport = (action: 'previous' | 'play' | 'pause' | 'next', label: string, size: number) =>
  button(undefined, player.action(action), { label, plain: true, emphasis: 'muted', style: () => icon(transportGlyphs[action], undefined, size, true) })
const controls = (size: number) => stack({ axis: 'horizontal', align: 'center', justify: 'center', gap: size * 0.9 },
  transport('previous', 'Previous', size * 0.7),
  when(transport('pause', 'Pause', size), playing),
  when(transport('play', 'Play', size), { ...playing, not: true }),
  transport('next', 'Next', size * 0.7),
)

const artwork = (size: number) => modify(image(player.field('artwork'), icon('music_note', undefined, 96, true), 'Cover artwork'),
  frame({ width: size, height: size }), clip(size / 16))

const words = (title: number, artist: number) => stack({ axis: 'vertical', gap: 8, align: 'start' },
  when(text(player.field('title'), 'title', { size: title, weight: 'regular', lines: 2 }), titled),
  when(text('Nothing playing', 'title', { size: title, weight: 'regular' }), { ...titled, present: false }),
  when(level(text(player.field('artist'), 'body', { size: artist, lines: 1 }), 'secondary'), { field: player.field('artist'), present: true }),
)

const timeline = progress(player.field('position'), player.field('duration'), { at: player.field('positionAt'), running: playing })
const coverLine = level(text(event.source, 'caption', { family: 'mono', size: 13, transform: 'uppercase', tracking: 'wide' }), 'tertiary')
const heading = stack({ axis: 'horizontal', justify: 'between', align: 'center' }, coverLine, countdown({ size: 13 }))

const landscape = (art: number, title: number, artist: number, control: number, gap: number) =>
  ({ padding: 'loose' as const, background: 'theme' as const, root: stack({ axis: 'vertical', gap: 24, align: 'stretch', fill: true },
    heading,
    stack({ axis: 'horizontal', gap, align: 'center', fill: true },
      artwork(art),
      stack({ axis: 'vertical', gap: gap * 0.7, align: 'stretch', justify: 'center', fill: true }, words(title, artist), timeline, controls(control)),
    ),
  ) })
const portrait = (art: number, title: number, artist: number, control: number) =>
  ({ padding: 'loose' as const, background: 'theme' as const, root: stack({ axis: 'vertical', gap: 24, align: 'stretch', fill: true },
    heading,
    stack({ axis: 'horizontal', justify: 'center' }, artwork(art)),
    words(title, artist), timeline, controls(control),
  ) })

// Doc 32: the artwork and type step with the size class; type never shrinks below what reads across a room.
const base = widget('demo.now-playing', '1.0.0', 'Now playing', [player], {
  'page/compact/landscape': landscape(260, 32, 18, 48, 32),
  'page/compact/portrait': portrait(300, 28, 18, 48),
  'page/regular/landscape': landscape(420, 44, 22, 64, 48),
  'page/regular/portrait': portrait(440, 40, 22, 64),
  'page/expanded/landscape': landscape(760, 64, 28, 80, 72),
  'page/expanded/portrait': portrait(760, 56, 26, 80),
}, { label: textSetting('Name', 'Now playing') }, { accent: { light: '#3f4b58', dark: '#3f4b58', tinted: 'key' } }, undefined, undefined, [presents('media.playing', player)])

export default preview(base, { ...moment, reports: { player: nowPlaying } })

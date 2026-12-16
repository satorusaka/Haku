import {
  button, clip, countdown, event, frame, icon, image, input, level, modify, presents, progress, stack, text, when, widget,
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

const base = widget('demo.now-playing', '1.0.0', 'Now playing', [player], {
  'page/landscape': { padding: 'loose', surface: 'brand', root: stack({ axis: 'vertical', gap: 24, align: 'stretch', fill: true },
    heading,
    stack({ axis: 'horizontal', gap: 56, align: 'center', fill: true },
      artwork(520),
      stack({ axis: 'vertical', gap: 40, align: 'stretch', justify: 'center', fill: true }, words(48, 24), timeline, controls(64)),
    ),
  ) },
  'page/portrait': { padding: 'loose', surface: 'brand', root: stack({ axis: 'vertical', gap: 32, align: 'stretch', fill: true },
    heading,
    stack({ axis: 'horizontal', justify: 'center' }, artwork(560)),
    words(40, 22), timeline, controls(64),
  ) },
}, {}, { accent: { light: '#3f4b58', dark: '#3f4b58', tinted: 'key' } }, undefined, undefined, [presents('media.playing', player)])

export default preview(base, { ...moment, reports: { player: nowPlaying } })

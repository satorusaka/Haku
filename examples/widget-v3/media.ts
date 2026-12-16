import {
  alternatives, button, cell, choiceRow, clip, drawer, fixed, flex, grid, icon, image, input, levelRow, modify, more,
  preferred, progress, section, stack, text, toggleRow, when, widget, preview
} from '@haku/sdk/v3'
import { moment } from './samples.ts'

const player = input('player', 'media.playback.v1')
const state = player.field('state')
const playing = {field:state, equals:'playing'} as const
const position = player.field('position')
const duration = player.field('duration')

const transportGlyphs = {previous:'skip_previous', play:'play_arrow', pause:'pause', next:'skip_next'} as const
const transportButton = (action:keyof typeof transportGlyphs, label:string) =>
  button(undefined, player.action(action), {
    label, plain:true, emphasis:'muted', style:()=>icon(transportGlyphs[action], undefined, 34, true),
  })

const playPause = stack({axis:'horizontal', align:'center', justify:'center', gap:0},
  when(transportButton('pause', 'Pause'), playing),
  when(transportButton('play', 'Play'), {...playing, not:true}),
)
// The More drawer (ADR-039): position, shuffle and repeat. The host draws the rows; the widget only says what they are.
const settingsDrawer = drawer([section(undefined,
  levelRow('Position', position, player.action('seek'), {arg:'position', min:0, max:604800, limits:{max:duration}}),
  toggleRow('Shuffle', player.field('shuffle'), player.action('setShuffle'), {arg:'shuffle', icon:'shuffle'}),
  choiceRow('Repeat', player.field('repeat'), player.action('setRepeat'), {arg:'repeat', options:player.field('repeatModes'),
    labels:{off:'Off', all:'All', one:'One'}, icons:{off:'repeat', all:'repeat', one:'repeat_one'}}),
)])
const cover = modify(image(player.field('artwork'), icon('music_note', undefined, 40, true), 'Cover artwork'), clip(8))
const heading = stack({axis:'vertical', align:'start', justify:'center', gap:2, fill:true},
  preferred(when(text(player.field('title'), 'title', {size:16, weight:'regular'}), {field:player.field('title'), present:true})),
  preferred(when(text('Nothing playing', 'title', {size:16, weight:'regular'}), {field:player.field('title'), present:false})),
  preferred(when(text(player.field('artist'), 'label', {size:13, weight:'regular'}), {field:state, equals:'idle', not:true})),
)
const header = stack({axis:'horizontal', align:'center', justify:'between', gap:4},
  heading, more(),
)
const status = progress(position, duration, {at:player.field('positionAt'), running:playing})

const layout = (detailsWidth:number, transportGap:number) => grid(
  [flex(), fixed(14), fixed(detailsWidth - 2), fixed(2)], [fixed(36), fixed(12), flex(), fixed(4)], [
    cell(1, 1, cover, 4),
    cell(1, 3, header),
    cell(3, 3, stack({axis:'horizontal', align:'center', justify:'center', gap:transportGap},
      transportButton('previous', 'Previous'), playPause, transportButton('next', 'Next'),
    ), 1, 2),
    cell(4, 3, status),
  ],
)

// The compact fit trades cover width for three distinct 44 CSS-pixel transport targets.
const base = widget('demo.media', '1.0.0', 'Media', [player], {
  // At the regular inset the transport row sits 12 units under the header, so the More target and Next target stay apart at 75%.
  '4x2':{surface:'brand', root:alternatives(layout(145, 3), layout(164, 15))},
}, {}, {accent:{light:'#3f4b58', dark:'#3f4b58', tinted:'key'}}, settingsDrawer)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { player: { state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', artwork: null, duration: 248, position: 100, positionAt: '2026-12-12T02:08:30Z', shuffle: false, repeat: 'off', repeatModes: ['off', 'all', 'one'], supports: { play: true, pause: true, next: true, previous: true, setVolume: false, shuffle: true, repeat: true, seek: true } } } })

import {
  alternatives, button, cell, clip, fixed, flex, grid, icon, image, input, label, modify, more,
  preferred, progress, range, stack, text, toggle, when, widget,
} from '@haku/sdk/v3'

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
const shuffle = toggle(player.field('shuffle'), player.action('setShuffle'), {
  label:'Shuffle', arg:'shuffle', style:s=>stack({axis:'horizontal', align:'center', justify:'center', gap:8},
    when({...icon('shuffle'), accent:true}, {field:s.value, equals:true}),
    when(icon('shuffle'), {field:s.value, equals:false}),
    text('Shuffle'),
  ),
})
const repeats = [['off','all','repeat','Off'],['all','one','repeat','All'],['one','off','repeat_one','One']] as const
const repeat = repeats.map(([current, target, glyph, label]) => when(button(player.field('repeat'), player.action('setRepeat'), {
  label:'Repeat: '+label, args:{repeat:target}, style:()=>stack({axis:'horizontal', align:'center', justify:'center', gap:8},
    {...icon(glyph), accent:current!=='off'}, text('Repeat · '+label),
  ),
}), {field:player.field('repeat'), equals:current}))
const seek = range(position, player.action('seek'), {
  arg:'position', label:'Position', min:0, max:604800, step:1, limits:{max:duration}, track:'bar',
  style:()=>text(''),
})
const cover = modify(image(player.field('artwork'), icon('music_note', undefined, 40, true), 'Cover artwork'), clip(8))
const heading = stack({axis:'vertical', align:'start', justify:'center', gap:2, fill:true},
  preferred(when(text(player.field('title'), 'title', {size:16, weight:'regular'}), {field:player.field('title'), present:true})),
  preferred(when(text('Nothing playing', 'title', {size:16, weight:'regular'}), {field:player.field('title'), present:false})),
  preferred(when(text(player.field('artist'), 'label', {size:13, weight:'regular'}), {field:state, equals:'idle', not:true})),
)
const header = stack({axis:'horizontal', align:'center', justify:'between', gap:4},
  heading, more('More', stack({axis:'vertical', align:'stretch', gap:4}, label('Position'), seek), shuffle, ...repeat),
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
export default widget('demo.media', '1.0.0', 'Media', [player], {
  // At the regular inset the transport row sits 12 units under the header, so the More target and Next target stay apart at 75%.
  '4x2':{surface:'brand', root:alternatives(layout(145, 3), layout(164, 15))},
}, {}, {accent:{light:'#3f4b58', dark:'#3f4b58', tinted:'key'}})

import { backgroundSetting, clock, glide, hand, line, mul, repeat, rotate, scene, stack, text, widget } from 'haku-sdk/widgets'

const watchFace = scene([100,100], [
  repeat(60, i => rotate(mul(i,6),50,50,line(50,5,50,9,1,'accent'))),
  // Live, the hands sweep; pinned to a time, they glide to the next one.
  glide(hand(clock.hourAngle,28,5,'primary',{sweep:'hour'})),
  glide(hand(clock.minuteAngle,14,2,'primary',{sweep:'minute'})),
], {equivalent:clock.shortTime,cadence:'minute'})

// A clock can sit straight on the page: the Owner may turn the tile background off (doc 31 §3).
export default widget('demo.watch', '1.1.0', 'Watch', [], {
  // A large clock is a calm face: the loose inset.
  '4x4': {padding:'loose',root:stack({axis:'vertical',align:'center',justify:'between',fill:true},
    watchFace,
    text(clock.shortTime,'label',{family:'mono',size:14,weight:'medium'}),
  )},
}, {background:backgroundSetting()})

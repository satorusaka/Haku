import { capsule, column, frame, icon, input, modify, range, setting, stack, text, textSetting, toggle, toggleSetting, value, widget } from '@haku/sdk/v3'
import type { V3Layout, V3Node, V3Ref } from '@haku/sdk/v3'

// The storage-neutral control can be reused independently of the device capability.
export function dimmable(key: string, title: string, capability: 'light.power.v1' | 'demo.dimmer.v1', color: string, referenceFaces = false) {
  const source = input('device', capability)
  const power = source.field('isOn')
  const switchPower = source.action('setPower')
  // v2's Light had "Show level meter" (ADR-024): off, the tile keeps its level reading but draws no level (HAK-354).
  const levelMeter = {showLevelMeter:toggleSetting('Show level meter',true)}
  const settings = {label:textSetting('Name',title),...(referenceFaces ? levelMeter : {})}
  const name = setting(settings,'label')
  const meter = referenceFaces ? {meter:setting(levelMeter,'showLevelMeter')} : {}
  const glyph = (state?:V3Ref) => icon('lightbulb',undefined,24,state)
  const labels = (size:number) => text(name,'title',{size,weight:'medium'})
  const switchFace = (state:V3Ref) => stack({axis:'horizontal',align:'center',justify:'start',gap:12,fill:true},
    glyph(state),
    stack({axis:'vertical',align:'start',justify:'center',gap:1},
      labels(14),
      value(state,{words:{on:'On',off:'Off'},typography:{size:13,weight:'regular'}}),
    ),
  )
  const switchNode = (compact:boolean) => toggle(power,switchPower,{
    label:title,arg:'isOn',style:s => compact ? glyph(s.value) : switchFace(s.value),
  })
  const level = (shown:V3Ref,size:number,unit?:string) => value(shown,{
    ...(unit ? {unit} : {}), words:{zero:'Off'}, typography:{size,weight:'thin'},
  })
  const adjust = (footprint:'1x2'|'2x2'|'4x1'|'4x2') => range(source.field('level'),source.action('setLevel'),{
    label:title,arg:'level',min:0,max:100,step:1,...meter,
    tap:{action:switchPower,arg:'isOn',value:power},
    policy:{send:'continuous',feedback:'optimistic'},
    axis:footprint==='1x2' || footprint==='2x2' ? 'vertical' : 'horizontal',
    drag:'relative',
    // Without a level (an on/off light) the face keeps the slider's arrangement, with On or Off in the level's place.
    tapStyle:s => footprint==='1x2' ? glyph(s.value)
      : footprint==='4x1' ? switchFace(s.value)
      : stack({axis:'vertical',align:'start',justify:'between',fill:true},labels(16),
        value(s.value,{words:{on:'On',off:'Off'},typography:{size:40,weight:'thin'}})),
    style:s => {
      if (footprint==='4x1') return stack({axis:'horizontal',align:'center',justify:'between',fill:true},
        // The icon and name take what the level leaves, so a long name ends in an ellipsis and the level stays on the tile.
        modify(stack({axis:'horizontal',align:'center',gap:12},glyph(power),modify(labels(14),frame({width:'fill'}))),frame({width:'fill'})),
        level(s.value,24,'%'))
      return stack({axis:'vertical',align:footprint==='1x2' ? 'center' : 'start',justify:'between',fill:true},
        footprint==='1x2' ? glyph(power) : labels(16),
        level(s.value,footprint==='1x2' ? 24 : 40,footprint==='1x2' ? undefined : '%'))
    },
  })
  // Controls on one row or one column are capsules (1x1 a circle); the widget declares it, per layout.
  const layouts: Record<string, V3Node | Omit<V3Layout,'footprint'>> = !referenceFaces ? {
    '1x1': capsule(toggle(power,switchPower,{label:title,arg:'isOn'})),
    '2x2':range(source.field('level'),source.action('setLevel'),{
      label:title,arg:'level',min:0,max:100,step:1,
      tap:{action:switchPower,arg:'isOn',value:power},
      policy:{send:'continuous',feedback:'optimistic'},
      style:s=>column(icon('lightbulb'),text(title,'label'),value(s.value,{unit:'%'})),
    }),
  } : {
    '1x1':capsule(switchNode(true)),'2x2':adjust('2x2'),'2x1':capsule(switchNode(false)),
    // Ranges (doc 36): the 1×2, 4×1 and 4×2 faces serve 1×2 to 1×4, 3×1 to 6×1 and 3×2 to 6×3.
    '1x2..1x4':capsule(adjust('1x2')),'3x1..6x1':capsule(adjust('4x1')),'3x2..6x3':adjust('4x2'),
  }
  return widget(key,'1.0.0',title,[source],layouts,settings,{accent:{light:color,dark:color,tinted:'key'}})
}

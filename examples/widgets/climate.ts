import { bleed, capsule, cell, choice, choiceRow, disc, drawer, environment, fixed, flex, grid, icon, input, listSetting, modify, more, optionIconsSetting, padding, pairRow, preferred, rule, section, setting, stack, stepper, stepperRow, text, toggle, toggleRow, value, when, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { adjustmentSettings, numericAdjustment } from './adjustment.ts'
import { withFailure } from './switches.ts'

const zone = input('zone','climate.control.v1')
const isOn = zone.field('isOn')
const mode = zone.field('mode')
const current = zone.field('current')
const offeredModes = zone.field('modes')
const fanMode = zone.field('fanMode')
const fanModes = zone.field('fanModes')
const modes = [
  ['auto','Auto','Auto','thermostat_auto'],
  ['heat','Heat','Heating','local_fire_department'],
  ['fan_only','Fan','Fan','mode_fan'],
  ['cool','Cool','Cooling','ac_unit'],
  ['heat_cool','Heat/Cool','Heat/Cool','swap_vert'],
  ['dry','Dry','Drying','water_drop'],
] as const
// The glyphs Haku gives a unit's fan and swing options, as the Home Assistant integration reports them (contracts'
// climateOptionIcons): the drawer draws them unless the Owner picks others.
const fanIcons = {
  auto:'mode_fan',on:'mode_fan',off:'power_settings_new',quiet:'volume_down',low:'speed_2',medium:'speed_3',high:'speed_4',
  middle:'speed_3',top:'speed_4',focus:'fan_focus',diffuse:'fan_indirect',
} as const
const swingIcons = {
  off:'power_settings_new',on:'swap_vertical_circle',both:'3d_rotation',vertical:'swap_vertical_circle',horizontal:'swap_horizontal_circle',
  up_down_auto:'swap_vertical_circle',highest:'vertical_align_top',middle:'vertical_align_center',lowest:'vertical_align_bottom','3d_auto':'3d_rotation',
} as const
const swingHorizontalIcons = {
  off:'power_settings_new',on:'swap_horizontal_circle',left_right_auto:'swap_horizontal_circle',left_left:'arrow_back',
  left_center:'south_west',center_center:'arrow_downward',center_right:'south_east',right_right:'arrow_forward',
  left_right:'arrows_outward',right_left:'horizontal_align_center','3d_auto':'3d_rotation',
} as const
// Home Assistant's swing values by name, as its climate card shows them (v2's); any other reads as the device gives it.
const swingLabels = {
  off:'Off',on:'On',both:'Both',vertical:'Vertical',horizontal:'Horizontal',up_down_auto:'Up/down auto',
  highest:'Highest',middle:'Middle',normal:'Normal',lowest:'Lowest','3d_auto':'3D auto',
}
const swingHorizontalLabels = {
  off:'Off',on:'On',left_right_auto:'Auto swing',left_left:'Left–Left',left_center:'Left–Center',center_center:'Center–Center',
  center_right:'Center–Right',right_right:'Right–Right',left_right:'Wide',right_left:'Spot','3d_auto':'3D auto',
}
const modeLabels = Object.fromEntries(modes.map(([id,word])=>[id,word]))
const modeIcons = Object.fromEntries(modes.map(([id,,,glyph])=>[id,glyph]))

// v2's settings (HAK-352): the mode chips the 4×4 shows and their order (never Off), and the icon of each mode, fan
// speed and swing direction, which the chips and the drawer draw before their own.
const settings = {
  ...adjustmentSettings,
  modes: listSetting('Modes',modes.map(([value,label,,icon])=>({value,label,icon})),{
    max:4,initial:['auto','heat','fan_only','cool'],offeredBy:offeredModes,
  }),
  modeIcons: optionIconsSetting('Mode icons',zone.field('modes')),
  fanIcons: optionIconsSetting('Fan icons',zone.field('fanModes')),
  swingIcons: optionIconsSetting('Swing up/down icons',zone.field('swingModes')),
  swingHorizontalIcons: optionIconsSetting('Swing left/right icons',zone.field('swingHorizontalModes')),
}
const name = setting(settings,'label')
// Every climate control is optimistic: a tap shows the asked-for power, mode, fan mode or target at once and holds it until
// the unit reports it. It swings back only when the command is refused, or the unit is still reporting something else
// 5 s after taking it. Units are slow to report (several seconds over IR bridges), so waiting read as an ignored tap.
const optimistic = {send:'release',feedback:'optimistic'} as const

const labelType = {size:13,weight:'regular',leading:'normal'} as const
const reading = {field:current,present:true}
const powered = {field:isOn,equals:true}
const unknownMode = modes.map(([id])=>({field:mode,equals:id,not:true}))
const caption = (copy:string) => text(copy,'label',labelType)
const temperature = (typography:NonNullable<Parameters<typeof value>[1]>['typography']) => {
  const unit = zone.field('unit')
  return [
    when(value(current,{unit:'°',digits:1,typography}),reading,{field:unit,equals:'°F',not:true}),
    when(value(current,{unit:'°F',unitStyle:'compact',digits:1,typography}),reading,{field:unit,equals:'°F'}),
  ]
}
// A failed command takes the state line's place while there is one, as v2's.
const status = (long:boolean) => stack({axis:'horizontal',gap:3,align:'center',justify:'start'},...withFailure(
  when(caption('Off'),{field:isOn,equals:false}),
  ...modes.map(([id,short,full])=>when(caption(long ? full : short),powered,{field:mode,equals:id})),
  when(caption('On'),powered,...unknownMode),
  ...(!long ? [
    when(caption('· now'),reading),
    ...temperature(labelType),
  ] : []),
))

const power = toggle(isOn,zone.action('setPower'),{
  label:'Power',arg:'isOn',emphasis:'accent',policy:optimistic,style:()=>icon('power_settings_new',undefined,20),
})
// v2's compact named control: shallow block insets leave room for two name lines and the state.
const namedInset = { padding: { vertical: 6, start: 16, end: 12 } }
const named = (long:boolean,compact=false) => stack({
  axis:'vertical',gap:0,fill:true,align:'start',justify:long?'center':'end',
},
  preferred(text(name,'title',{size:compact?14:16,weight:'medium',leading:'normal',...(compact || !long ? {lines:2} : {})})),
  status(long),
)
const compact = toggle(isOn,zone.action('setPower'),{
  label:'Power',arg:'isOn',plain:true,policy:optimistic,
  style:()=>stack({axis:'horizontal',align:'center',justify:'start',fill:true,gap:12},
    when(disc(icon('power_settings_new',undefined,20)),{field:isOn,equals:false}),
    when(disc(icon('power_settings_new',undefined,20)),powered,...unknownMode),
    ...modes.map(([id,,,glyph])=>when(disc(icon(glyph,undefined,20)),powered,{field:mode,equals:id})),
    named(true,true),
  ),
})

const target = numericAdjustment(zone,'°',32,optimistic)
const fanLabels = [['auto','Auto'],['low','Low'],['medium','Mid'],['high','High'],['on','On'],['off','Off'],['quiet','Quiet']] as const
// v2 hid the fan stepper while the unit offers no fan modes, an empty list as much as a missing one, so the target keeps
// the right half on its own.
const firstFanMode = {ref:`${fanModes.ref}.0`}
const fan = when(stepper(fanMode,zone.action('setFanMode'),{
  label:'Fan mode',arg:'fanMode',axis:'vertical',policy:optimistic,controls:'leading',domain:{choices:fanModes},
  decrement:icon('keyboard_arrow_down',undefined,24),increment:icon('keyboard_arrow_up',undefined,24),
  style:s=>stack({axis:'vertical',align:'end',justify:'center',gap:0},
    caption('Fan mode'),
    ...fanLabels.map(([id,word])=>when(value(word,{typography:{size:32,weight:'thin'}}),{field:s.value,equals:id})),
    when(value(s.value,{typography:{size:32,weight:'thin'}}),...fanLabels.map(([id])=>({field:s.value,equals:id,not:true}))),
  ),
}),{field:firstFanMode,present:true})

// The More drawer (ADR-039) lists every setting the widget has: power and target, then mode, fan and swing.
const settingsDrawer = drawer([
  section(undefined,
    toggleRow('Power',isOn,zone.action('setPower'),{arg:'isOn',policy:optimistic}),
    stepperRow('Target',zone.field('target'),zone.action('setTarget'),{
      arg:'target',unit:'°',policy:optimistic,domain:{min:zone.field('min'),max:zone.field('max'),step:zone.field('step')},
    }),
  ),
  // Every mode the unit offers but off, which Power covers; mode, fan and swing options show the Owner's icons first.
  section('Mode',choiceRow('Mode',mode,zone.action('setMode'),{
    arg:'mode',policy:optimistic,options:offeredModes,exclude:['off'],labels:modeLabels,icons:modeIcons,owner:{icons:setting(settings,'modeIcons')},
  })),
  section('Fan',choiceRow('Fan',fanMode,zone.action('setFanMode'),{
    arg:'fanMode',policy:optimistic,options:fanModes,labels:{medium:'Mid'},icons:fanIcons,owner:{icons:setting(settings,'fanIcons')},
  })),
  section('Swing',pairRow(
    choiceRow('Up and down',zone.field('swing'),zone.action('setSwing'),{
      arg:'swing',policy:optimistic,options:zone.field('swingModes'),labels:swingLabels,icons:swingIcons,owner:{icons:setting(settings,'swingIcons')},
    }),
    choiceRow('Left and right',zone.field('swingHorizontal'),zone.action('setSwingHorizontal'),{
      arg:'swingHorizontal',policy:optimistic,options:zone.field('swingHorizontalModes'),labels:swingHorizontalLabels,icons:swingHorizontalIcons,
      owner:{icons:setting(settings,'swingHorizontalIcons')},
    }),
  )),
],name)
const disclosure = modify(more(),padding(4))
const compactZoom = {field:environment('zoom'),equals:75}
// The mode chips (HAK-352): the Owner's modes the unit offers, in their order, as v2's round chips with the current one
// on the selected disc; icons are the Owner's, else the mode's glyph. At 75% zoom three fit, the current mode among them.
const chips = (limit:number) => choice(mode,zone.action('setMode'),{
  label:'Mode',arg:'mode',policy:optimistic,options:offeredModes,labels:modeLabels,icons:modeIcons,appearance:'chips',limit,selected:[powered],
  owner:{order:setting(settings,'modes'),icons:setting(settings,'modeIcons')},
})
const modeChips = [when(chips(4),{...compactZoom,not:true}),when(chips(3),compactZoom)]
const header = (withName:boolean) => stack({
  axis:'horizontal',align:'center',justify:'between',gap:withName?14:0,
},power,...(withName ? [named(true)] : []),disclosure)
const left = stack({axis:'vertical',fill:true,align:'stretch',justify:'between',gap:0},header(false),named(false))
const currentReading = when(stack({axis:'vertical',align:'start',justify:'center',gap:0},
  caption('Current'),...temperature({size:32,weight:'medium'}),
),reading)
const upper = stack({axis:'vertical',fill:true,align:'stretch',justify:'between',gap:0},
  header(true),
  stack({axis:'horizontal',align:'center',justify:'between',gap:4},
    currentReading,
    stack({axis:'horizontal',align:'center',justify:'end',gap:4},rule('vertical'),...modeChips),
  ),
)

const base = widget('demo.climate','1.0.0','Climate',[zone],{
  // The control regions bleed to the tile edges they touch (doc 24); everything else sits at the regular inset.
  '4x2..6x3':grid([fixed(125),fixed(14),flex()],[flex()],[
    cell(1,1,left),cell(1,3,modify(target,bleed('vertical'),bleed('trailing'))),
  ]),
  '4x4..6x6':grid([flex(),flex()],[fixed(132),fixed(10),fixed(1.34),flex()],[
    cell(1,1,upper,1,2),cell(3,1,modify(rule('horizontal'),bleed('horizontal')),1,2),
    cell(4,1,modify(fan,bleed('leading'),bleed('bottom'))),cell(4,2,modify(target,bleed('trailing'),bleed('bottom'))),
  ]),
  '2x1':capsule(compact, namedInset),
  '2x2':left,
},settings,undefined,settingsDrawer)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { zone: { isOn: true, unit: '°C', target: 24, min: 16, max: 30, step: 0.5, current: 33.5, mode: 'cool', modes: ['cool', 'auto', 'heat', 'fan_only'], fanMode: 'auto', fanModes: ['auto', 'low', 'high'] } } })

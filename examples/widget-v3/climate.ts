import { bleed, button, capsule, cell, choiceRow, disc, drawer, environment, fixed, flex, grid, icon, input, modify, more, padding, pairRow, preferred, rule, section, setting, stack, stepper, stepperRow, text, toggle, toggleRow, value, when, widget, preview } from '@haku/sdk/v3'
import { moment } from './samples.ts'
import { adjustmentSettings as settings, numericAdjustment } from './adjustment.ts'
import { withFailure } from './switches.ts'

const zone = input('zone','climate.control.v1')
const name = setting(settings,'label')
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
  label:'Power',arg:'isOn',emphasis:'accent',style:()=>icon('power_settings_new',undefined,20),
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
  label:'Power',arg:'isOn',plain:true,
  style:()=>stack({axis:'horizontal',align:'center',justify:'start',fill:true,gap:12},
    when(disc(icon('power_settings_new',undefined,20)),{field:isOn,equals:false}),
    when(disc(icon('power_settings_new',undefined,20)),powered,...unknownMode),
    ...modes.map(([id,,,glyph])=>when(disc(icon(glyph,undefined,20)),powered,{field:mode,equals:id})),
    named(true,true),
  ),
})

const target = numericAdjustment(zone,'°')
const fanLabels = [['auto','Auto'],['low','Low'],['medium','Mid'],['high','High'],['on','On'],['off','Off'],['quiet','Quiet']] as const
const fan = when(stepper(fanMode,zone.action('setFanMode'),{
  label:'Fan mode',arg:'fanMode',axis:'vertical',controls:'leading',domain:{choices:fanModes},
  decrement:icon('keyboard_arrow_down',undefined,24),increment:icon('keyboard_arrow_up',undefined,24),
  style:s=>stack({axis:'vertical',align:'end',justify:'center',gap:0},
    caption('Fan mode'),
    ...fanLabels.map(([id,word])=>when(value(word,{typography:{size:32,weight:'thin'}}),{field:s.value,equals:id})),
    when(value(s.value,{typography:{size:32,weight:'thin'}}),...fanLabels.map(([id])=>({field:s.value,equals:id,not:true}))),
  ),
}),{field:fanModes,present:true})

// The More drawer (ADR-039) lists every setting the widget has: power and target, then mode, fan and swing.
const settingsDrawer = drawer([
  section(undefined,
    toggleRow('Power',isOn,zone.action('setPower'),{arg:'isOn'}),
    stepperRow('Target',zone.field('target'),zone.action('setTarget'),{
      arg:'target',unit:'°',domain:{min:zone.field('min'),max:zone.field('max'),step:zone.field('step')},
    }),
  ),
  section('Mode',choiceRow('Mode',mode,zone.action('setMode'),{
    arg:'mode',options:offeredModes,
    labels:Object.fromEntries(modes.map(([id,word])=>[id,word])),icons:Object.fromEntries(modes.map(([id,,,glyph])=>[id,glyph])),
  })),
  section('Fan',choiceRow('Fan',fanMode,zone.action('setFanMode'),{arg:'fanMode',options:fanModes})),
  section('Swing',pairRow(
    choiceRow('Up and down',zone.field('swing'),zone.action('setSwing'),{arg:'swing',options:zone.field('swingModes')}),
    choiceRow('Left and right',zone.field('swingHorizontal'),zone.action('setSwingHorizontal'),{arg:'swingHorizontal',options:zone.field('swingHorizontalModes')}),
  )),
],name)
const disclosure = modify(more(),padding(4))
const compactZoom = {field:environment('zoom'),equals:75}
const chips = modes.slice(0,4).flatMap(([id,word,,glyph])=>{
  const chip = (selected:boolean) => button(mode,zone.action('setMode'),{
    label:word,args:{mode:id},emphasis:selected ? 'muted' : 'subdued',style:()=>icon(glyph,undefined,24),
  })
  const available = {field:offeredModes,includes:id}
  const fullZoom = {...compactZoom,not:true}
  const off = {field:isOn,equals:false}
  const different = {field:mode,equals:id,not:true}
  const offFace = [
    when(chip(false),available,powered,different,...(id==='auto' || id==='cool' ? [] : [fullZoom])),
    when(chip(false),available,off,...(id==='fan_only' ? [fullZoom] : [])),
  ]
  if (id==='heat') offFace.push(when(chip(false),available,powered,different,compactZoom,{field:mode,equals:'fan_only',not:true}))
  return [when(chip(true),available,powered,{field:mode,equals:id}),...offFace]

})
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
    stack({axis:'horizontal',align:'center',justify:'end',gap:4},rule('vertical'),...chips),
  ),
)

const base = widget('demo.climate','1.0.0','Climate',[zone],{
  // The control regions bleed to the tile edges they touch (doc 24); everything else sits at the regular inset.
  '4x2':grid([fixed(125),fixed(14),flex()],[flex()],[
    cell(1,1,left),cell(1,3,modify(target,bleed('vertical'),bleed('trailing'))),
  ]),
  '4x4':grid([flex(),flex()],[fixed(132),fixed(10),fixed(1.34),flex()],[
    cell(1,1,upper,1,2),cell(3,1,modify(rule('horizontal'),bleed('horizontal')),1,2),
    cell(4,1,modify(fan,bleed('leading'),bleed('bottom'))),cell(4,2,modify(target,bleed('trailing'),bleed('bottom'))),
  ]),
  '2x1':capsule(compact, namedInset),
  '2x2':left,
},settings,undefined,settingsDrawer)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { zone: { isOn: true, unit: '°C', target: 24, min: 16, max: 30, step: 0.5, current: 33.5, mode: 'cool', modes: ['cool', 'auto', 'heat', 'fan_only'], fanMode: 'auto', fanModes: ['auto', 'low', 'high'] } } })

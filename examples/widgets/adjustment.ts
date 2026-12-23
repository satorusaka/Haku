import { cell, flex, grid, icon, input, row, setting, stack, stepper, text, textSetting, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetAction, WidgetPolicy, WidgetRef } from 'haku-sdk/widgets'

export const adjustmentSettings = { label: textSetting('Name','Living Room') }
type AdjustmentInput = {
  field: (name: 'target' | 'min' | 'max' | 'step' | 'unit') => WidgetRef
  action: (name: 'setTarget') => WidgetAction
}

/** `policy`: how the stepper sends and shows a step; the host's safe default (sent on release, shown once confirmed) when left out. */
export function numericAdjustment(zone: AdjustmentInput, unitLabel?: string, readoutSize = 32, policy?: WidgetPolicy) {
  const unit = zone.field('unit')
  const typography = {size:readoutSize,weight:'thin'} as const
  return stepper(zone.field('target'),zone.action('setTarget'),{
    label:'Target',arg:'target',axis:'vertical',controls:'trailing',...(policy ? {policy} : {}),
    domain:{min:zone.field('min'),max:zone.field('max'),step:zone.field('step')},
    decrement:icon('remove',undefined,24),increment:icon('add',undefined,24),
    style:s=>stack({axis:'vertical',align:'start',justify:'center',gap:0},
      text('Target','label',{size:13,weight:'regular'}),
      ...(unitLabel === '°' ? [
        when(value(s.value,{unit:'°',digits:1,typography}),{field:unit,equals:'°F',not:true}),
        when(value(s.value,{unit:'°F',unitStyle:'compact',digits:1,typography}),{field:unit,equals:'°F'}),
      ] : [value(s.value,{unit,typography})]),
    ),
  })
}

export function capacity() {
  const zone = input('zone','demo.capacity.v1')
  const target = numericAdjustment(zone,undefined,26)
  const settings = {label:textSetting('Name','Storage')}
  return widget('demo.storage','1.0.0','Storage',[zone],{
    '4x2':grid([flex(),flex()],[flex()],[cell(1,1,row(
      text(setting(settings,'label'),'title'), value(zone.field('current'),{unit:zone.field('unit')}),
    )),cell(1,2,target)]),
  },settings)
}
